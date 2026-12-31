import { SALARY_CATEGORY_CODE } from "@/lib/domain/caisse";

/** Professeur El Boukhari, aussi propriétaire du centre. */
export const OWNER_TEACHER_ID = "40000000-0000-4000-8000-000000000012";

type Movement = { amount: number; paidOn: string };
type Figures = { in: number; out: number; left: number };

export type RevenuePayment = { amount: number; studentId: string; levelCode: string; subjects: string[]; periodMonth: string };

/** Ce qu'un paiement rapporte pour une matière : « payment » est sa place dans la liste reçue. */
export type RevenuePart = { payment: number; teacherId: string | null; amount: number };

/** Partage un montant selon des poids, en dirhams entiers, sans perdre ni créer un dirham. */
export function splitAmount(amount: number, weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const safe = total > 0 ? weights : weights.map(() => 1);
  const sum = total > 0 ? total : weights.length;
  const raw = safe.map((weight) => (amount * weight) / sum);
  const parts = raw.map(Math.floor);
  let left = amount - parts.reduce((a, b) => a + b, 0);
  const order = raw.map((value, index) => ({ index, frac: value - Math.floor(value) })).sort((a, b) => b.frac - a.frac);
  for (const { index } of order) {
    if (left <= 0) break;
    parts[index] += 1;
    left -= 1;
  }
  return parts;
}

/**
 * Argent apporté par chaque prof : un paiement est partagé entre les matières de la formule,
 * au prorata du prix de chaque matière seule (un pack n'est jamais compté deux fois).
 */
export function attributeRevenue(input: {
  payments: RevenuePayment[];
  singlePrice: Map<string, number>;
  teacherFor: (studentId: string, subject: string, periodMonth: string, levelCode: string) => string | null;
}): { byTeacher: Map<string, number>; unattributed: number; parts: RevenuePart[] } {
  const allParts: RevenuePart[] = [];
  const byTeacher = new Map<string, number>();
  let unattributed = 0;
  input.payments.forEach((payment, position) => {
    if (payment.subjects.length === 0) {
      unattributed += payment.amount;
      return;
    }
    const weights = payment.subjects.map((subject) => input.singlePrice.get(`${payment.levelCode}:${subject}`) ?? 0);
    const parts = weights.some((weight) => weight <= 0)
      ? splitAmount(payment.amount, payment.subjects.map(() => 1))
      : splitAmount(payment.amount, weights);
    payment.subjects.forEach((subject, index) => {
      const teacher = input.teacherFor(payment.studentId, subject, payment.periodMonth, payment.levelCode);
      allParts.push({ payment: position, teacherId: teacher, amount: parts[index] });
      if (teacher) byTeacher.set(teacher, (byTeacher.get(teacher) ?? 0) + parts[index]);
      else unattributed += parts[index];
    });
  });
  return { byTeacher, unattributed, parts: allParts };
}

export type TeacherInput = {
  id: string;
  name: string;
  students: number;
  paidStudents: number;
  revenue: number;
  /** Salaire dû selon les règles du centre. */
  salary: number;
  /** Versements + charges « Salaires profs » du mois. */
  paidOut: number;
  /** Montant par élève selon les règles (DH). */
  rates: number[];
  /** Le calcul du salaire : montant par élève × nombre d'élèves payés. */
  salaryParts?: SalaryPart[];
};

export type SalaryPart = { levelCode: string; rate: number; count: number };

/** Une ligne par niveau et par tarif : un prof à deux niveaux a deux tarifs fixes, ce n'est pas une réduction. */
export function salaryBreakdown(lines: { studentId: string; levelCode: string; payable: number }[]): SalaryPart[] {
  // Un prof qui donne deux matières au même élève : une seule ligne pour cet élève.
  const students = new Map<string, { levelCode: string; rate: number }>();
  for (const { studentId, levelCode, payable } of lines) {
    const key = JSON.stringify([studentId, levelCode]);
    students.set(key, { levelCode, rate: (students.get(key)?.rate ?? 0) + payable });
  }
  const parts = new Map<string, SalaryPart>();
  for (const { levelCode, rate } of students.values()) {
    if (rate <= 0) continue;
    const key = JSON.stringify([levelCode, rate]);
    parts.set(key, { levelCode, rate, count: (parts.get(key)?.count ?? 0) + 1 });
  }
  return [...parts.values()].sort((a, b) => b.levelCode.localeCompare(a.levelCode) || b.rate - a.rate);
}

export type SimpleTeacher = TeacherInput & {
  unpaidStudents: number;
  remaining: number;
  /** Ce que le prof coûte au centre ce mois : rémunération due, hors avances. */
  cost: number;
  centerShare: number;
  percent: number | null;
  overpaid: number;
  isOwner: boolean;
};

export type SimpleOverview = {
  day: Figures;
  month: Figures;
  teachers: SimpleTeacher[];
  totals: { revenue: number; salary: number; paid: number; remaining: number; overpaid: number; centerShare: number };
  /** Encaissements du mois qu'aucun prof ne porte (élève sans groupe, autre mois…). */
  unattributed: number;
  /** Charges « Salaires profs » qu'on n'a pas pu relier à un prof. */
  unassignedSalaries: number;
  net: { income: number; salaries: number; charges: number; profit: number };
  owner: { found: boolean; salary: number; center: number; total: number; salaryMissing: boolean };
  missingRules: string[];
};

const figures = (inn: number, out: number): Figures => ({ in: inn, out, left: inn - out });

export function computeSimpleOverview(input: {
  day: string;
  month: string;
  /** Dernier jour compté du mois : aujourd'hui, ou la fin du mois s'il est passé. */
  monthTo: string;
  entries: Movement[];
  /** L'argent compté sur ce mois par l'administrateur ; sinon, celui entré pendant le mois. */
  monthIncome?: number;
  expenses: (Movement & { categoryCode: string | null })[];
  teachers: TeacherInput[];
  unattributed: number;
  unassignedSalaries: number;
  missingRules?: string[];
  ownerId?: string;
}): SimpleOverview {
  const { day, month, monthTo, ownerId = OWNER_TEACHER_ID } = input;
  const charges = input.expenses.filter((row) => row.categoryCode !== SALARY_CATEGORY_CODE);
  const sum = (rows: Movement[], from: string, to: string) =>
    rows.reduce((total, row) => (row.paidOn >= from && row.paidOn <= to ? total + row.amount : total), 0);

  const teachers: SimpleTeacher[] = input.teachers
    .filter((teacher) => teacher.students > 0 || teacher.revenue > 0 || teacher.paidOut > 0 || teacher.id === ownerId)
    .map((teacher) => {
      const remaining = Math.max(0, teacher.salary - teacher.paidOut);
      const cost = teacher.salary;
      return {
        ...teacher,
        unpaidStudents: teacher.students - teacher.paidStudents,
        remaining,
        cost,
        centerShare: teacher.revenue - cost,
        percent: teacher.revenue > 0 && teacher.salary > 0 ? Math.round((teacher.salary / teacher.revenue) * 100) : null,
        overpaid: Math.max(0, teacher.paidOut - teacher.salary),
        isOwner: teacher.id === ownerId,
      };
    })
    .sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || b.students - a.students || a.name.localeCompare(b.name, "fr"));

  const add = (pick: (teacher: SimpleTeacher) => number) => teachers.reduce((total, teacher) => total + pick(teacher), 0);
  const month_ = figures(input.monthIncome ?? sum(input.entries, month, monthTo), sum(charges, month, monthTo));
  const salaries = add((teacher) => teacher.cost) + input.unassignedSalaries;
  const profit = month_.in - salaries - month_.out;
  const owner = teachers.find((teacher) => teacher.isOwner);

  return {
    day: figures(sum(input.entries, day, day), sum(charges, day, day)),
    month: month_,
    teachers,
    totals: {
      revenue: add((teacher) => teacher.revenue),
      salary: add((teacher) => teacher.salary),
      paid: add((teacher) => teacher.paidOut),
      remaining: add((teacher) => teacher.remaining),
      overpaid: add((teacher) => teacher.overpaid),
      centerShare: add((teacher) => teacher.centerShare),
    },
    unattributed: input.unattributed,
    unassignedSalaries: input.unassignedSalaries,
    net: { income: month_.in, salaries, charges: month_.out, profit },
    owner: {
      found: Boolean(owner),
      salary: owner?.cost ?? 0,
      center: profit,
      total: (owner?.cost ?? 0) + profit,
      salaryMissing: !owner || owner.rates.every((rate) => rate <= 0),
    },
    missingRules: input.missingRules ?? [],
  };
}

/** Mois après les charges et la rémunération due aux autres profs : celle du propriétaire n'est pas une sortie. */
export function monthAfterSalaries({ month, net, owner }: Pick<SimpleOverview, "month" | "net" | "owner">) {
  const salaries = net.salaries - owner.salary;
  return { in: month.in, charges: month.out, salaries, left: month.in - month.out - salaries };
}

/** Nombre d'élèves en darija : « 10 تلامذ » mais « 11 تلميذ ». */
export function studentsInDarija(count: number): string {
  if (count === 0) return "حتى تلميذ";
  if (count === 1) return "تلميذ واحد";
  if (count === 2) return "جوج تلامذ";
  return `${count} ${count <= 10 ? "تلامذ" : "تلميذ"}`;
}

export function paidCharge(payments: { amount_dh: number; voided_at: string | null }[]) {
  return payments.reduce((sum, p) => p.voided_at ? sum : sum + Number(p.amount_dh), 0);
}

type AdminCharge = {
  label: string;
  due_date: string;
  category: { code: string | null } | null;
  payments: { amount_dh: number; voided_at: string | null }[];
};

// La date de la fiche admin fait foi, même si le règlement a été saisi plus tard.
export function overviewCharges(rows: AdminCharge[]) {
  return rows.flatMap((row) => {
    const categoryCode = row.category?.code ?? null;
    if (categoryCode === SALARY_CATEGORY_CODE) return [];
    const amount = paidCharge(row.payments);
    return amount > 0 ? [{ label: row.label, amount, paidOn: row.due_date, categoryCode }] : [];
  });
}

export type DayPayment = { name: string; level: string; amount: number };

/** Paiements d'un jour, une ligne par élève : la somme des lignes est le total entré ce jour-là. */
export function paymentsOfDay(rows: { studentId: string; name: string; level: string; amount: number; paidOn: string }[], day: string): DayPayment[] {
  const students = new Map<string, DayPayment>();
  for (const { studentId, name, level, amount, paidOn } of rows) {
    if (paidOn !== day) continue;
    const line = students.get(studentId) ?? { name, level, amount: 0 };
    line.amount += amount;
    students.set(studentId, line);
  }
  return [...students.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export type DailyOverview = SimpleOverview & {
  dailyPayments: DayPayment[];
  registrations: { name: string; level: string }[];
  dailyCharges: { label: string; amount: number; date: string }[];
};

// Le propriétaire conserve à la fois sa rémunération et la part du centre.
export function gainForOwner(teacher: SimpleTeacher) {
  return teacher.isOwner ? teacher.revenue : teacher.centerShare;
}

/** Ce qui reste au propriétaire dans Excellence : sa part chez les autres profs, sa matière entière, moins les charges. « other » : le reste, pour que la somme soit exacte. */
export function ownerPocket({ teachers, net, owner }: Pick<SimpleOverview, "teachers" | "net" | "owner">) {
  const fromTeachers = teachers.reduce((sum, teacher) => (teacher.isOwner ? sum : sum + teacher.centerShare), 0);
  const subject = teachers.reduce((sum, teacher) => (teacher.isOwner ? sum + teacher.revenue : sum), 0);
  return { fromTeachers, subject, charges: net.charges, total: owner.total, other: owner.total - (fromTeachers + subject - net.charges) };
}

export function combinedGain(teachers: SimpleTeacher[]) {
  return teachers.reduce((sum, teacher) => sum + gainForOwner(teacher), 0);
}
