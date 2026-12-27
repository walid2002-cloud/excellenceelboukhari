import { expect, it } from "vitest";
import type { ShareLine } from "./billing";
import type { SheetRow } from "./teacher-sheet";
import { storyText, teacherStory } from "./teacher-story";

const row = (studentId: string, counted: number, status: SheetRow["status"]): SheetRow => ({ studentId, name: studentId, levels: ["1BAC"], subjects: ["FR"], paid: counted, counted, salary: 200, status });
const lines = (studentId: string, codes: string[]) => codes.map((subjectCode) => ({ studentId, subjectCode, teacherId: subjectCode === "FR" ? "m" : "autre" }) as ShareLine);

it("compte les élèves par formule, sans perdre un dirham", () => {
  const rows = [row("a", 300, "paid"), row("b", 300, "paid"), row("c", 280, "paid"), row("d", 286, "paid"), row("e", 0, "early"), row("f", 100, "partial"), row("g", 0, "unpaid"), row("h", 300, "other")];
  const story = teacherStory("m", rows, [
    ...lines("a", ["FR"]), ...lines("b", ["FR", "MATH"]), ...lines("c", ["FR", "MATH", "PC"]), ...lines("d", ["FR", "MATH", "PC", "HG", "EI"]),
    ...lines("e", ["FR"]), ...lines("f", ["FR"]), ...lines("g", ["FR"]),
  ]);
  expect(story.parts.map((part) => [part.label, part.students, part.amount])).toEqual([
    ["غير الفرنسية", 2, 300], ["جوج مواد", 1, 300], ["باك ديال 3 مواد", 1, 280], ["باك ديال 5 مواد", 1, 286],
    ["باقي عليهم شي حاجة", 1, 100], ["خلاص ديال شهر آخر", 1, 300],
  ]);
  for (const part of story.parts) {
    expect(part.lines.reduce((sum, line) => sum + line.students * line.price, 0)).toBe(part.amount);
    expect(part.lines.reduce((sum, line) => sum + line.students, 0)).toBe(part.students);
  }
  const revenue = rows.reduce((sum, item) => sum + item.counted, 0);
  expect(story.parts.reduce((sum, part) => sum + part.amount, 0)).toBe(revenue);
  const text = storyText({ name: "محسن", revenue, salary: 1000, paidStudents: 5, isOwner: false }, story, "دجنبر 2026");
  expect(text).toContain("تلميذ واحد × 286 درهم = 286 درهم");
  expect(text).toContain("السنتر كيبقى ليه: 566 درهم");
});

it("montre le prix multiplié par le nombre d'élèves, et pourquoi il change", () => {
  const rows = [row("a", 300, "paid"), row("b", 300, "paid"), row("c", 200, "paid"), { ...row("d", 280, "paid"), paid: 700 }];
  const story = teacherStory("m", rows, [...["a", "b", "c"].flatMap((id) => lines(id, ["FR"])), ...lines("d", ["FR", "MATH", "PC"])], new Map([["1BAC:FR", 300]]));
  expect(story.parts[0].lines).toEqual([
    { students: 2, price: 300, note: null },
    { students: 1, price: 200, note: "قل من الثمن العادي: 300 درهم" },
  ]);
  expect(story.parts[1].lines[0].note).toBe("الخلاص 700 درهم، منها 280 درهم ديال الفرنسية");
});
