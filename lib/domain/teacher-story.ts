import type { ShareLine } from "@/lib/domain/billing";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import type { SheetRow } from "@/lib/domain/teacher-sheet";

export type StoryPart = { label: string; students: number; amount: number };
export type TeacherStory = { parts: StoryPart[]; early: number; unpaid: number };

/**
 * D'où vient l'argent compté pour un prof : combien d'élèves pour sa matière seule, combien pour chaque pack.
 * La somme des montants donne exactement « شحال دخّل للسنتر ».
 */
export function teacherStory(teacherId: string, rows: SheetRow[], lines: ShareLine[]): TeacherStory {
  const taken = new Map<string, Set<string>>();
  const own = new Set<string>();
  for (const line of lines) {
    // Toutes les matières de l'élève, même chez les autres profs.
    taken.set(line.studentId, (taken.get(line.studentId) ?? new Set()).add(line.subjectCode));
    if (line.teacherId === teacherId) own.add(line.subjectCode);
  }
  const alone = own.size === 1 ? `غير ${SUBJECT_NAMES[[...own][0]] ?? [...own][0]}` : "غير مادة وحدة";
  const labels = new Map<number, string>([[1, alone], [2, "جوج مواد"]]);

  const settled = rows.filter((row) => row.status === "paid" || row.status === "early");
  const bySize = new Map<number, StoryPart>();
  for (const row of settled) {
    const size = taken.get(row.studentId)?.size ?? row.subjects.length;
    const part = bySize.get(size) ?? { label: labels.get(size) ?? `باك ديال ${size} مواد`, students: 0, amount: 0 };
    part.students += 1;
    part.amount += row.counted;
    bySize.set(size, part);
  }
  const group = (label: string, status: SheetRow["status"]): StoryPart[] => {
    const found = rows.filter((row) => row.status === status);
    return found.length ? [{ label, students: found.length, amount: found.reduce((sum, row) => sum + row.counted, 0) }] : [];
  };
  return {
    parts: [
      ...[...bySize].sort(([a], [b]) => a - b).map(([, part]) => part),
      ...group("باقي عليهم شي حاجة", "partial"),
      ...group("خلاص ديال شهر آخر", "other"),
    ],
    early: rows.filter((row) => row.status === "early").length,
    unpaid: rows.filter((row) => row.status === "unpaid").length,
  };
}

const dh = (value: number) => `${String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, " ")} درهم`;

/** Le même calcul en texte simple, à copier et envoyer. */
export function storyText(teacher: { name: string; revenue: number; salary: number; paidStudents: number; isOwner: boolean }, story: TeacherStory, month: string): string {
  return [
    `الحساب ديال ${teacher.name.trim()} · ${month}`,
    `اللي مخلصين: ${studentsInDarija(teacher.paidStudents)}`,
    "",
    ...story.parts.map((part) => `- ${part.label}: ${studentsInDarija(part.students)} = ${dh(part.amount)}`),
    "",
    `المجموع اللي دخل: ${dh(teacher.revenue)}`,
    ...(teacher.isOwner ? [] : [`الأستاذ كياخد: ${dh(teacher.salary)}`, `السنتر كيبقى ليه: ${dh(teacher.revenue - teacher.salary)}`]),
    ...(story.early ? [`${studentsInDarija(story.early)} من المخلصين خلصو قبل هاد الشهر، فلوسهم ما محسوباش هنا.`] : []),
    ...(story.unpaid ? [`مازال ما خلصو والو: ${studentsInDarija(story.unpaid)}`] : []),
  ].join("\n");
}
