import { CLASS_SLOTS, type ClassSlot } from "@/lib/domain/class-slots";

/** « next » : inscrit en fin de mois, son premier mois à payer est le suivant. « free » : il ne paie rien. */
export type SlotStatus = "paid" | "unpaid" | "next" | "free";

export type SlotStudent = {
  id: string;
  name: string;
  phone: string | null;
  parentPhone: string | null;
  hasPhoto: boolean;
  status: SlotStatus;
};

export type SlotRoster = { slot: ClassSlot; students: SlotStudent[]; paid: number; unpaid: number };

type Input = {
  month: string;
  students: { id: string; name: string; phone: string | null; parentPhone: string | null; hasPhoto: boolean; active: boolean }[];
  members: { studentId: string; groupId: string; joinedOn: string; leftOn: string | null }[];
  /** Élèves sans aucune inscription payante, dans la classe en ce moment. */
  free?: Set<string>;
  enrollments: { studentId: string; levelCode: string; subjects: string[]; startMonth: string; endMonth: string | null }[];
  /** Mois en cours et suivants. */
  installments: { studentId: string; month: string; due: number; paid: number; paidInMonth?: boolean }[];
};

/** Premier jour de l'année scolaire (1er septembre) du mois donné. */
export const schoolYearStart = (month: string): string => {
  const year = Number(month.slice(0, 4));
  return `${Number(month.slice(5, 7)) >= 9 ? year : year - 1}-09-01`;
};

/**
 * Les élèves de chaque groupe d'horaire, avec leur paiement du mois.
 * Un élève retiré par l'administrateur, ou qui ne suit plus la matière, n'y est plus.
 */
export function slotRosters(input: Input): { rosters: SlotRoster[]; withoutSlot: number } {
  const { month } = input;
  const yearStart = schoolYearStart(month);
  const slotIds = new Set(CLASS_SLOTS.map((slot) => slot.id));

  // Un seul groupe par élève : celui qu'il a maintenant, sinon le dernier qu'il a quitté.
  const last = new Map<string, Input["members"][number]>();
  const rank = (row: Input["members"][number]) => `${row.leftOn ?? "9999-12-31"}|${row.joinedOn}`;
  for (const row of input.members) {
    if (!slotIds.has(row.groupId) || (row.leftOn && row.leftOn < yearStart)) continue;
    const known = last.get(row.studentId);
    if (!known || rank(row) > rank(known)) last.set(row.studentId, row);
  }

  const follows = (studentId: string, slot: ClassSlot, when: (row: Input["enrollments"][number]) => boolean) =>
    input.enrollments.some((row) => row.studentId === studentId && row.levelCode === slot.levelCode && row.subjects.includes(slot.subjectCode) && when(row));
  const now = (row: Input["enrollments"][number]) => row.startMonth <= month && (!row.endMonth || row.endMonth >= month);
  const later = (row: Input["enrollments"][number]) => row.startMonth > month;

  const isFree = (studentId: string) => Boolean(input.free?.has(studentId)) && !last.get(studentId)?.leftOn;
  const statusOf = (studentId: string, slot: ClassSlot): SlotStatus => {
    if (isFree(studentId)) return "free";
    const all = input.installments.filter((row) => row.studentId === studentId);
    if (follows(studentId, slot, now)) {
      // Même règle que le reste de l'app : dès qu'il a payé, le mois est réglé.
      const due = all.filter((row) => row.month === month);
      const settled = due.length > 0 && due.every((row) => row.paid >= row.due);
      return settled || due.some((row) => row.paid > 0 && row.paidInMonth !== false) ? "paid" : "unpaid";
    }
    if (!follows(studentId, slot, later)) return "unpaid";
    const first = all.filter((row) => row.month > month);
    return first.length > 0 && first.every((row) => row.paid >= row.due) ? "paid" : "next";
  };

  const rosters = CLASS_SLOTS.map((slot) => {
    const students = input.students
      .filter((student) => student.active && last.get(student.id)?.groupId === slot.id
        && (isFree(student.id) || follows(student.id, slot, now) || follows(student.id, slot, later)))
      .map(({ active: _active, ...student }): SlotStudent => ({
        ...student,
        status: statusOf(student.id, slot),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    const paid = students.filter((student) => student.status === "paid").length;
    const unpaid = students.filter((student) => student.status === "unpaid").length;
    return { slot, students, paid, unpaid };
  });

  const withoutSlot = input.students.filter((student) =>
    student.active && !last.has(student.id) && CLASS_SLOTS.some((slot) => follows(student.id, slot, now) || follows(student.id, slot, later))).length;
  return { rosters, withoutSlot };
}
