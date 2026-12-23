export type SalaryTeacher = {
  id: string;
  name: string;
  active: boolean;
  /** Niveaux et matières enseignés, pour départager deux profs du même prénom. */
  groups: { level: string; subject: string }[];
};
export type TeacherSalary = { id: string; name: string; amount: number };
export type TeacherSalaries = { rows: TeacherSalary[]; unassigned: number };

const IGNORED = new Set(["prof", "maitre", "khlas", "salaire", "paie"]);

const plain = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Même clé pour « mohssine » et « Mohcine », « Hichame » et « Hicham ». */
function soundKey(word: string): string {
  return word.replace(/c(?=[eiy])/g, "s").replace(/(.)\1+/g, "$1").replace(/e$/, "");
}

const words = (value: string) => plain(value).split(/[^a-z0-9]+/).filter(Boolean);
const nameKeys = (value: string) => words(value).filter((word) => word.length > 2 && !IGNORED.has(word)).map(soundKey);

/**
 * Retrouve le prof d'une charge « Salaires profs » d'après son libellé.
 * En cas de doute, renvoie null : on n'attribue jamais un salaire au hasard.
 */
export function matchTeacher(label: string, teachers: SalaryTeacher[]): string | null {
  const labelWords = words(label);
  const labelKeys = new Set(labelWords.map(soundKey));
  const scored = teachers
    .filter((teacher) => teacher.active)
    .map((teacher) => {
      const names = nameKeys(teacher.name).filter((key) => labelKeys.has(key)).length;
      const context = Math.max(
        0,
        ...teacher.groups.map((group) => {
          const subject = words(group.subject)[0] ?? "";
          const level = labelWords.includes(plain(group.level)) ? 2 : 0;
          const taught = labelWords.some((word) => word.length > 1 && subject.startsWith(word)) ? 1 : 0;
          return level + taught;
        }),
      );
      return { id: teacher.id, names, context };
    })
    .filter((candidate) => candidate.names > 0)
    .sort((a, b) => b.names - a.names || b.context - a.context);
  const [first, second] = scored;
  if (!first) return null;
  if (second && second.names === first.names && second.context === first.context) return null;
  return first.id;
}

/** Total versé à chaque prof : versements + charges classées en salaires. */
export function salariesByTeacher(
  teachers: SalaryTeacher[],
  payouts: { teacherId: string; amount: number }[],
  salaryExpenses: { label: string; amount: number }[],
): TeacherSalaries {
  const totals = new Map<string, number>();
  let unassigned = 0;
  const add = (id: string | null, amount: number) => {
    if (id && teachers.some((teacher) => teacher.id === id)) totals.set(id, (totals.get(id) ?? 0) + amount);
    else unassigned += amount;
  };
  payouts.forEach((payout) => add(payout.teacherId, payout.amount));
  salaryExpenses.forEach((expense) => add(matchTeacher(expense.label, teachers), expense.amount));
  const rows = teachers
    .filter((teacher) => teacher.active || totals.has(teacher.id))
    .map((teacher) => ({ id: teacher.id, name: teacher.name.trim(), amount: totals.get(teacher.id) ?? 0 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "fr"));
  return { rows, unassigned };
}
