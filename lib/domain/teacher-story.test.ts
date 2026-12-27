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
  expect(story.parts).toEqual([
    { label: "غير الفرنسية", students: 2, amount: 300 },
    { label: "جوج مواد", students: 1, amount: 300 },
    { label: "باك ديال 3 مواد", students: 1, amount: 280 },
    { label: "باك ديال 5 مواد", students: 1, amount: 286 },
    { label: "باقي عليهم شي حاجة", students: 1, amount: 100 },
    { label: "خلاص ديال شهر آخر", students: 1, amount: 300 },
  ]);
  const revenue = rows.reduce((sum, item) => sum + item.counted, 0);
  expect(story.parts.reduce((sum, part) => sum + part.amount, 0)).toBe(revenue);
  const text = storyText({ name: "محسن", revenue, salary: 1000, paidStudents: 5, isOwner: false }, story, "دجنبر 2026");
  expect(text).toContain("- باك ديال 5 مواد: تلميذ واحد = 286 درهم");
  expect(text).toContain("السنتر كيبقى ليه: 566 درهم");
});
