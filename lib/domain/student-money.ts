import type { ShareLine } from "@/lib/domain/billing";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";

/**
 * L'argent est compté par élève, jamais découpé par matière :
 * ce qu'il a payé, moins la part fixe de chacun de ses profs, et le reste est pour le centre.
 */
export type StudentMoney = {
  studentId: string;
  name: string;
  levels: string[];
  subjects: string[];
  /** Tout ce que l'élève a versé ce mois-ci, pack compris. */
  paid: number;
  /** Part de chaque prof ; 0 tant que l'élève n'a pas tout payé. */
  shares: { teacherId: string; amount: number }[];
  /** Une de ses matières n'a pas encore de prof. */
  unassigned: boolean;
  /** « other » : versement pour un autre mois, sans salaire à compter ce mois-ci. */
  status: "paid" | "early" | "partial" | "unpaid" | "other";
};

export type MoneyPayment = { amount: number; studentId: string; name: string; levelCode: string; subjects: string[]; periodMonth: string };

const add = <T,>(values: T[], value: T) => { if (value && !values.includes(value)) values.push(value); };
const ORDER: Record<StudentMoney["status"], number> = { paid: 0, early: 0, partial: 1, unpaid: 2, other: 3 };

export function studentMoney(input: {
  month: string;
  lines: ShareLine[];
  payments: MoneyPayment[];
  /** Prof d'une matière pour un autre mois que celui-ci. */
  teacherFor: (studentId: string, subject: string, periodMonth: string, levelCode: string) => string | null;
}): StudentMoney[] {
  const rows = new Map<string, StudentMoney & { settled: boolean }>();
  const rowOf = (studentId: string, name: string, period: string) => {
    const key = `${studentId}|${period}`;
    const row = rows.get(key) ?? { studentId, name, levels: [], subjects: [], paid: 0, shares: [], unassigned: false, status: period === input.month ? "unpaid" : "other", settled: true };
    rows.set(key, row);
    return row;
  };
  const share = (row: StudentMoney, teacherId: string | null, amount: number) => {
    if (!teacherId) { row.unassigned = true; return; }
    const known = row.shares.find((item) => item.teacherId === teacherId);
    if (known) known.amount += amount;
    else row.shares.push({ teacherId, amount });
  };

  for (const line of input.lines) {
    const row = rowOf(line.studentId, line.studentName, input.month);
    add(row.levels, line.levelCode);
    add(row.subjects, line.subjectCode);
    share(row, line.teacherId, line.payable);
    row.settled &&= line.studentPaid ?? (line.amountDue > 0 && line.amountPaid >= line.amountDue);
  }
  for (const payment of input.payments) {
    const row = rowOf(payment.studentId, payment.name, payment.periodMonth);
    row.paid += payment.amount;
    add(row.levels, payment.levelCode);
    if (row.status !== "other") continue;
    for (const subject of payment.subjects) {
      add(row.subjects, subject);
      share(row, input.teacherFor(payment.studentId, subject, payment.periodMonth, payment.levelCode), 0);
    }
  }
  return [...rows.values()]
    .map(({ settled, ...row }): StudentMoney => ({
      ...row,
      status: row.status === "other" ? "other" : settled && row.subjects.length > 0 ? (row.paid > 0 ? "paid" : "early") : row.paid > 0 ? "partial" : "unpaid",
    }))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, "fr"));
}

/** Plusieurs profs se partagent cet élève : son argent va dans les packs. */
export const isShared = (row: StudentMoney) => row.shares.length + (row.unassigned ? 1 : 0) > 1;
export const hasTeacher = (row: StudentMoney, teacherId: string) => row.shares.some((share) => share.teacherId === teacherId);
/** Ce qui part vers les profs. La part du propriétaire reste chez lui : elle n'est pas une sortie. */
export const teachersCost = (row: StudentMoney, ownerId: string) => row.shares.reduce((sum, share) => sum + (share.teacherId === ownerId ? 0 : share.amount), 0);

export type Slice = { students: number; paid: number; teachers: number; gain: number };

export function slice(rows: StudentMoney[], ownerId: string): Slice {
  const counted = rows.filter((row) => row.status !== "unpaid");
  const paid = counted.reduce((sum, row) => sum + row.paid, 0);
  const teachers = counted.reduce((sum, row) => sum + teachersCost(row, ownerId), 0);
  return { students: new Set(counted.map((row) => row.studentId)).size, paid, teachers, gain: paid - teachers };
}

/** « 5 élèves : 700 − (200 + 100 + 150) = 250 » */
export type StoryLine = { students: number; paid: number; shares: { name: string; amount: number }[]; gain: number; note: string | null };
export type StoryPart = { label: string; students: number; gain: number; lines: StoryLine[] };

/** Regroupe les élèves qui ont payé pareil et dont les profs prennent pareil. */
export function moneyStory(rows: StudentMoney[], context: {
  ownerId: string;
  names: Map<string, string>;
  /** Prix normal d'une matière seule : « niveau:matière ». */
  singlePrice?: Map<string, number>;
}): StoryPart[] {
  const { ownerId, names, singlePrice } = context;
  const parts = new Map<string, { order: number; label: string; lines: Map<string, StoryLine> }>();
  for (const row of rows) {
    if (row.status === "unpaid") continue;
    const size = row.subjects.length;
    const label = size === 1 ? `غير ${SUBJECT_NAMES[row.subjects[0]] ?? row.subjects[0]}` : size === 2 ? "جوج مواد" : `باك ديال ${size} مواد`;
    const normal = size === 1 && row.levels.length === 1 ? singlePrice?.get(`${row.levels[0]}:${row.subjects[0]}`) : undefined;
    const note = row.status === "other" ? "خلاص ديال شهر آخر"
      : row.status === "early" ? "خلصو قبل هاد الشهر، والأستاذ كياخد حقو دابا"
        : row.status === "partial" ? "مازال ما كملوش الخلاص، والأساتذة مازال ما تحسبوش"
          : row.unassigned ? "كاينة مادة بلا أستاذ"
            : normal && row.paid < normal ? `ريدكسيون: الثمن العادي ${normal} درهم`
              : row.shares.some((share) => share.teacherId === ownerId) ? "الحصة ديال البوخاري كتبقى ليك" : null;
    const shares = row.shares.filter((share) => share.teacherId !== ownerId && share.amount > 0)
      .map((share) => ({ name: names.get(share.teacherId) ?? "أستاذ", amount: share.amount }))
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "fr"));
    const part = parts.get(label) ?? { order: size, label, lines: new Map<string, StoryLine>() };
    parts.set(label, part);
    const key = JSON.stringify([row.paid, shares, note]);
    const line = part.lines.get(key) ?? { students: 0, paid: row.paid, shares, gain: row.paid - teachersCost(row, ownerId), note };
    line.students += 1;
    part.lines.set(key, line);
  }
  return [...parts.values()].sort((a, b) => a.order - b.order).map(({ label, lines }) => {
    const list = [...lines.values()].sort((a, b) => b.students - a.students || b.paid - a.paid);
    return {
      label, lines: list,
      students: list.reduce((sum, line) => sum + line.students, 0),
      gain: list.reduce((sum, line) => sum + line.students * line.gain, 0),
    };
  });
}

export const dh = (value: number) => `${value < 0 ? "-" : ""}${String(Math.abs(Math.round(value))).replace(/\B(?=(\d{3})+$)/g, " ")} درهم`;

const lineText = (line: StoryLine, count: (value: number) => string) => {
  const teachers = line.shares.map((share) => `${share.name} ${share.amount}`).join(" + ");
  return `${count(line.students)}: ${line.paid}${teachers ? ` − (${teachers})` : ""} = ${dh(line.gain)}${line.students > 1 ? ` على كل واحد، يعني ${dh(line.students * line.gain)}` : ""}${line.note ? ` ← ${line.note}` : ""}`;
};

/** Le calcul en texte simple, à copier et envoyer. */
export function storyText(title: string, blocks: { heading: string; parts: StoryPart[]; total: string }[], count: (value: number) => string, end: string[] = []): string {
  return [
    title,
    ...blocks.filter((block) => block.parts.length).flatMap((block) => [
      "", `*${block.heading}*`,
      ...block.parts.flatMap((part) => [`${part.label}:`, ...part.lines.map((line) => `- ${lineText(line, count)}`)]),
      block.total,
    ]),
    ...(end.length ? ["", ...end] : []),
  ].join("\n");
}
