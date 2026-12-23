import { SALARY_CATEGORY_CODE } from "@/lib/domain/caisse";

type Movement = { amount: number; paidOn: string };
type TeacherInput = { id: string; name: string; students: number; salary: number; payouts: number; charges: number };

export type SimpleTeacher = { id: string; name: string; students: number; salary: number; received: number };
export type SimpleOverview = {
  day: { in: number; out: number };
  month: { in: number; out: number };
  teachers: SimpleTeacher[];
  received: number;
};

/**
 * Chiffres de la page en darija.
 * Une charge classée « salaires » est comptée chez le prof, jamais une deuxième fois dans les charges.
 */
export function computeSimpleOverview(input: {
  day: string;
  month: string;
  monthEnd: string;
  entries: Movement[];
  expenses: (Movement & { categoryCode: string | null })[];
  teachers: TeacherInput[];
}): SimpleOverview {
  const { day, month, monthEnd } = input;
  const charges = input.expenses.filter((row) => row.categoryCode !== SALARY_CATEGORY_CODE);
  const sum = (rows: Movement[], from: string, to: string) =>
    rows.reduce((total, row) => (row.paidOn >= from && row.paidOn <= to ? total + row.amount : total), 0);
  const teachers = input.teachers
    .map(({ payouts, charges: inCharges, ...teacher }) => ({ ...teacher, received: payouts + inCharges }))
    .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name, "fr"));
  return {
    day: { in: sum(input.entries, day, day), out: sum(charges, day, day) },
    month: { in: sum(input.entries, month, monthEnd), out: sum(charges, month, monthEnd) },
    teachers,
    received: teachers.reduce((total, teacher) => total + teacher.received, 0),
  };
}

/** Nombre d'élèves en darija : « 10 تلامذ » mais « 11 تلميذ ». */
export function studentsInDarija(count: number): string {
  if (count === 0) return "حتى تلميذ";
  if (count === 1) return "تلميذ واحد";
  if (count === 2) return "جوج تلامذ";
  return `${count} ${count <= 10 ? "تلامذ" : "تلميذ"}`;
}
