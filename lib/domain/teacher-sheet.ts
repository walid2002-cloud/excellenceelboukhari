import type { ShareLine } from "@/lib/domain/billing";
import type { RevenuePart, RevenuePayment } from "@/lib/domain/simple-overview";

export type SheetRow = {
  studentId: string;
  name: string;
  levels: string[];
  /** Codes des matières de la formule, pour expliquer le partage d'un pack. */
  subjects: string[];
  /** Ce que l'élève a versé ce mois-ci pour les formules où ce prof enseigne. */
  paid: number;
  /** La partie de ces versements comptée pour ce prof. */
  counted: number;
  salary: number;
  /** « other » : le versement concerne un autre mois, l'élève n'est pas dans sa liste ce mois-ci. */
  status: "paid" | "early" | "partial" | "unpaid" | "other";
};

const ORDER: Record<SheetRow["status"], number> = { paid: 0, early: 0, partial: 1, unpaid: 2, other: 3 };

/** Une ligne par élève ; la somme des colonnes donne exactement les chiffres de la page. */
export function teacherSheetRows(input: {
  teacherId: string;
  lines: ShareLine[];
  payments: (RevenuePayment & { name: string })[];
  parts: RevenuePart[];
}): SheetRow[] {
  const rows = new Map<string, SheetRow & { settled: boolean }>();
  const row = (studentId: string, name: string, status: SheetRow["status"]) => {
    const current = rows.get(studentId) ?? { studentId, name, levels: [], subjects: [], paid: 0, counted: 0, salary: 0, status, settled: true };
    rows.set(studentId, current);
    return current;
  };
  const add = (values: string[], value: string) => { if (value && !values.includes(value)) values.push(value); };

  for (const line of input.lines) {
    if (line.teacherId !== input.teacherId) continue;
    const current = row(line.studentId, line.studentName, "unpaid");
    add(current.levels, line.levelCode);
    add(current.subjects, line.subjectCode);
    current.salary += line.payable;
    current.settled &&= line.studentPaid ?? (line.amountDue > 0 && line.amountPaid >= line.amountDue);
  }
  const seen = new Set<number>();
  for (const part of input.parts) {
    if (part.teacherId !== input.teacherId) continue;
    const payment = input.payments[part.payment];
    const current = row(payment.studentId, payment.name, "other");
    add(current.levels, payment.levelCode);
    payment.subjects.forEach((subject) => add(current.subjects, subject));
    current.counted += part.amount;
    if (!seen.has(part.payment)) current.paid += payment.amount;
    seen.add(part.payment);
  }
  return [...rows.values()]
    .map(({ settled, ...current }) => ({
      ...current,
      status: current.status === "other" ? current.status : settled ? (current.paid > 0 ? "paid" as const : "early" as const) : current.paid > 0 ? "partial" as const : "unpaid" as const,
    }))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, "fr"));
}

export type ShortStudent = { studentId: string; name: string; counted: number; salary: number; missing: number; early: boolean };

/** Élèves qui ont fait entrer moins que la part du prof ; « early » : payé avant ce mois, rien n'est perdu. */
export function shortStudents(rows: SheetRow[]): ShortStudent[] {
  return rows
    .filter((row) => row.salary > row.counted)
    .map(({ studentId, name, counted, salary, status }) => ({ studentId, name, counted, salary, missing: salary - counted, early: status === "early" }))
    .sort((a, b) => Number(a.early) - Number(b.early) || b.missing - a.missing || a.name.localeCompare(b.name, "fr"));
}
