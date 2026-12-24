import { expect, it } from "vitest";
import { splitRuns, teacherSheetPdf } from "./teacher-sheet-pdf";

it("garde les nombres et les noms latins entiers au milieu de l'arabe", () => {
  expect(splitRuns("1 216 درهم")).toEqual(["1 216", " ", "درهم"]);
  expect(splitRuns("12 تلميذ · خلصو 10")).toEqual(["12", " ", "تلميذ", " ", "·", " ", "خلصو", " ", "10"]);
  expect(splitRuns("الماط + SVT")).toEqual(["الماط", " ", "+", " ", "SVT"]);
  expect(splitRuns("الأستاذ: PROF AMINE")).toEqual(["الأستاذ", ":", " ", "PROF AMINE"]);
});

it("tient sur plusieurs pages, avec des noms longs, arabes ou accentués", async () => {
  const names = ["فاطمة الزهراء بنعلي", "Été Zoé", "Un Nom Vraiment Très Très Long Pour La Colonne", "Emoji 😀"];
  const statuses = ["paid", "early", "partial", "unpaid", "other"] as const;
  const rows = Array.from({ length: 99 }, (_, index) => ({
    studentId: String(index), name: names[index % 4], levels: ["2BAC"], subjects: index % 2 ? ["MATH", "PC", "SVT"] : ["MATH"],
    paid: 700, counted: 233, salary: 150, status: statuses[index % 5],
  }));
  const teacher = {
    id: "a", name: "PROF AMINE", students: 99, paidStudents: 91, unpaidStudents: 8, revenue: 21137, salary: 13650, paidOut: 0, rates: [150],
    remaining: 13650, cost: 13650, centerShare: 7487, percent: 65, overpaid: 0, isOwner: false,
  };
  const bytes = await teacherSheetPdf({ teacher, rows, today: "2026-12-24" });
  if (process.env.PDF_OUT) (await import("node:fs")).writeFileSync(process.env.PDF_OUT, bytes);
  expect(bytes.length).toBeGreaterThan(20000);
});
