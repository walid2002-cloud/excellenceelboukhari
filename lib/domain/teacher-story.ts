import type { ShareLine } from "@/lib/domain/billing";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import type { SheetRow } from "@/lib/domain/teacher-sheet";

/** « 34 élèves × 300 DH » ; « note » dit d'où vient ce prix quand ce n'est pas le prix normal. */
export type StoryLine = { students: number; price: number; note: string | null };
export type StoryPart = { label: string; students: number; amount: number; lines: StoryLine[] };
export type TeacherStory = { parts: StoryPart[]; unpaid: number };

/**
 * D'où vient l'argent compté pour un prof : combien d'élèves pour sa matière seule, combien pour chaque pack.
 * La somme des montants donne exactement « شحال دخّل للسنتر ».
 */
export function teacherStory(teacherId: string, rows: SheetRow[], lines: ShareLine[], singlePrice: Map<string, number> = new Map()): TeacherStory {
  const taken = new Map<string, Set<string>>();
  const own = new Set<string>();
  for (const line of lines) {
    // Toutes les matières de l'élève, même chez les autres profs.
    taken.set(line.studentId, (taken.get(line.studentId) ?? new Set()).add(line.subjectCode));
    if (line.teacherId === teacherId) own.add(line.subjectCode);
  }
  const code = own.size === 1 ? [...own][0] : null;
  const subject = code ? SUBJECT_NAMES[code] ?? code : null;
  const alone = subject ? `غير ${subject}` : "غير مادة وحدة";
  const labels = new Map<number, string>([[1, alone], [2, "جوج مواد"]]);

  const noteOf = (row: SheetRow): string | null => {
    if (row.status === "early") return "الخلاص كان قبل هاد الشهر، ما محسوبش هنا";
    if (row.status === "partial") return "مازال ما كملش الخلاص";
    if (row.paid > row.counted) return `الخلاص ${dh(row.paid)}، منها ${dh(row.counted)} ${subject ? `ديال ${subject}` : "ديال هاد الأستاذ"}`;
    const normal = code && row.levels.length === 1 ? singlePrice.get(`${row.levels[0]}:${code}`) : undefined;
    return normal && row.status === "paid" && row.counted < normal ? `قل من الثمن العادي: ${dh(normal)}` : null;
  };
  /** Le même prix pour la même raison : une seule ligne « nombre × prix ». */
  const partOf = (label: string, group: SheetRow[]): StoryPart => {
    const byPrice = new Map<string, StoryLine>();
    for (const row of group) {
      const note = noteOf(row), key = `${row.counted}|${note}`;
      const line = byPrice.get(key) ?? { students: 0, price: row.counted, note };
      line.students += 1;
      byPrice.set(key, line);
    }
    return {
      label, students: group.length, amount: group.reduce((sum, row) => sum + row.counted, 0),
      lines: [...byPrice.values()].sort((a, b) => b.students - a.students || b.price - a.price),
    };
  };

  const settled = rows.filter((row) => row.status === "paid" || row.status === "early");
  const bySize = new Map<number, SheetRow[]>();
  for (const row of settled) {
    const size = taken.get(row.studentId)?.size ?? row.subjects.length;
    bySize.set(size, [...(bySize.get(size) ?? []), row]);
  }
  const group = (label: string, status: SheetRow["status"]): StoryPart[] => {
    const found = rows.filter((row) => row.status === status);
    return found.length ? [partOf(label, found)] : [];
  };
  return {
    parts: [
      ...[...bySize].sort(([a], [b]) => a - b).map(([size, group]) => partOf(labels.get(size) ?? `باك ديال ${size} مواد`, group)),
      ...group("باقي عليهم شي حاجة", "partial"),
      ...group("خلاص ديال شهر آخر", "other"),
    ],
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
    ...story.parts.flatMap((part) => [
      `*${part.label}: ${studentsInDarija(part.students)}*`,
      ...part.lines.map((line) => `${studentsInDarija(line.students)} × ${dh(line.price)} = ${dh(line.students * line.price)}${line.note ? ` ← ${line.note}` : ""}`),
      `المجموع ديالهم: ${dh(part.amount)}`,
      "",
    ]),
    ...(story.parts.length > 1 ? [`${story.parts.map((part) => dh(part.amount).replace(" درهم", "")).join(" + ")} = ${dh(teacher.revenue)}`] : []),
    `المجموع اللي دخل: ${dh(teacher.revenue)}`,
    ...(teacher.isOwner ? [] : [`الأستاذ كياخد: ${dh(teacher.salary)}`, `السنتر كيبقى ليه: ${dh(teacher.revenue - teacher.salary)}`]),
    ...(story.unpaid ? [`مازال ما خلصو والو: ${studentsInDarija(story.unpaid)}`] : []),
  ].join("\n");
}
