import { installmentBalance, type InstallmentStatus } from "@/lib/domain/billing";
import { daysBetween } from "@/lib/dates";

/** Une échéance d'un élève pour un mois. */
export type MonthInstallment = {
  due: number;
  paid: number;
  dueDate: string;
  /** Faux : payé seulement avant le début du mois (matière ajoutée en avance), le reste du mois est encore à payer. */
  paidInMonth?: boolean;
  /** Il a payé ½ mois, 10 jours ou une semaine : ce n'est pas une réduction. */
  part?: boolean;
};
export type MonthEnrollment = { monthly_amount_dh: number; start_month: string; end_month: string | null };

/** L'inscription qui compte pour ce mois (la plus récente quand l'élève a changé de matières). */
export function activeEnrollmentsForMonth<T extends { start_month: string; end_month: string | null }>(
  enrollments: T[],
  month: string,
): T[] {
  const covering = enrollments.filter(
    (e) => e.start_month <= month && (e.end_month == null || e.end_month >= month),
  );
  if (covering.length <= 1) return covering;
  const rankEnd = (e: T) => e.end_month ?? "9999-12-01";
  const maxEnd = covering.reduce((max, e) => (rankEnd(e) > max ? rankEnd(e) : max), "");
  const bestEnd = covering.filter((e) => rankEnd(e) === maxEnd);
  const maxStart = bestEnd.reduce((max, e) => (e.start_month > max ? e.start_month : max), "");
  return bestEnd.filter((e) => e.start_month === maxStart);
}

export type MonthBalance = {
  status: InstallmentStatus | "none";
  due: number;
  paid: number;
  remaining: number;
  /** Il a donné moins que son prix : la différence est une réduction, pas un reste. */
  discount: number;
  dueDate: string | null;
  daysLate: number;
};

/**
 * La seule règle de l'app pour dire si un élève a payé un mois. Au centre, personne ne paie en
 * plusieurs fois : dès qu'il a payé, le mois est réglé et la différence avec son prix est une réduction.
 */
export function monthBalance(input: {
  month: string;
  today: string;
  installments: MonthInstallment[];
  enrollments: MonthEnrollment[];
}): MonthBalance {
  const { installments, today, month } = input;
  if (installments.length === 0) {
    return { status: "none", due: 0, paid: 0, remaining: 0, discount: 0, dueDate: null, daysLate: 0 };
  }
  const billed = installments.reduce((sum, row) => sum + row.due, 0);
  const paid = installments.reduce((sum, row) => sum + row.paid, 0);
  const monthly = activeEnrollmentsForMonth(input.enrollments, month).reduce((sum, row) => sum + row.monthly_amount_dh, 0);
  const price = monthly > 0 && monthly < billed ? monthly : billed;
  const open = installments.filter((row) => row.due > row.paid);
  const dueDate = (open.length > 0 ? open : installments).map((row) => row.dueDate).sort()[0];
  const settled = paid >= price || installments.some((row) => row.paid > 0 && row.paidInMonth !== false);
  const due = settled ? Math.min(price, paid) : price;
  const { status, remaining } = installmentBalance({ amountDue: due, amountPaid: paid, dueDate, today });
  return {
    status,
    due,
    paid,
    remaining,
    discount: settled && !installments.some((row) => row.part) ? Math.max(0, price - paid) : 0,
    dueDate,
    daysLate: status === "overdue" ? daysBetween(dueDate, today) : 0,
  };
}

/** Partage ce que l'élève donne entre ses matières ; s'il donne moins que le prix, chacune baisse un peu. */
export function splitAmount(amount: number, rooms: number[]): number[] {
  const total = rooms.reduce((sum, room) => sum + room, 0);
  let left = Math.min(amount, total);
  const parts = rooms.map((room) => {
    const part = total > 0 ? Math.floor((left === total ? total : amount) * room / total) : 0;
    return Math.min(room, part);
  });
  left -= parts.reduce((sum, part) => sum + part, 0);
  for (let index = 0; left > 0 && index < parts.length; index += 1) {
    const extra = Math.min(left, rooms[index] - parts[index]);
    parts[index] += extra;
    left -= extra;
  }
  return parts;
}

export type FollowUpInput = {
  id: string;
  levelId: string;
  name: string;
  /** Tous ses mois facturés, avec leur solde. */
  months: { month: string; balance: MonthBalance }[];
};

/**
 * paid : le mois est réglé · late : 1 à N jours de retard · gone : plus de N jours, à rappeler ·
 * double : inscrit deux fois, l'autre fiche a payé · waiting : son jour de paiement n'est pas passé.
 */
export type FollowUpKind = "paid" | "late" | "gone" | "double" | "waiting" | "none";

export type FollowUp = {
  kind: FollowUpKind;
  daysLate: number;
  remaining: number;
  /** Mois en retard, du plus ancien au plus récent. */
  lateMonths: string[];
  /** Fiche qui a payé, pour un élève inscrit deux fois. */
  twinId: string | null;
};

/** Même nom, dans n'importe quel ordre (prénom / nom inversés). */
const nameKey = (name: string) =>
  name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(" ");

/** Range chaque élève inscrit dans une seule liste, au jour d'aujourd'hui. */
export function followUps(students: FollowUpInput[], month: string, callAfterDays: number): Map<string, FollowUp> {
  const current = (student: FollowUpInput) => student.months.find((row) => row.month === month)?.balance;
  const paidTwins = new Map<string, string>();
  for (const student of students) {
    const balance = current(student);
    if (balance && balance.paid > 0 && balance.remaining === 0) paidTwins.set(`${student.levelId}|${nameKey(student.name)}`, student.id);
  }
  return new Map(students.map((student): [string, FollowUp] => {
    const now = current(student);
    const late = student.months.filter((row) => row.balance.status === "overdue").sort((a, b) => a.month.localeCompare(b.month));
    const paidNow = Boolean(now && now.due > 0 && now.remaining === 0);
    const base = {
      daysLate: Math.max(0, ...late.map((row) => row.balance.daysLate)),
      remaining: late.reduce((sum, row) => sum + row.balance.remaining, 0),
      lateMonths: late.map((row) => row.month),
      twinId: null,
    };
    // Une seule liste par élève : s'il a payé ce mois, il est avec ceux qui ont payé et nulle part ailleurs.
    if (paidNow || late.length === 0) {
      const kind: FollowUpKind = paidNow ? "paid" : now && now.remaining > 0 ? "waiting" : "none";
      return [student.id, { ...base, kind, remaining: now?.remaining ?? 0 }];
    }
    const twinId = paidTwins.get(`${student.levelId}|${nameKey(student.name)}`) ?? null;
    if (twinId && twinId !== student.id && student.months.every((row) => row.balance.paid === 0)) {
      return [student.id, { ...base, kind: "double", twinId }];
    }
    return [student.id, { ...base, kind: base.daysLate > callAfterDays ? "gone" : "late" }];
  }));
}
