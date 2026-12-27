import { readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, it } from "vitest";
import { splitRuns } from "./darija-pen";
import { teacherSheetPdf } from "./teacher-sheet-pdf";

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
    paid: 700, shares: [{ teacherId: "a", amount: 150 }, { teacherId: "b", amount: 200 }], unassigned: false, status: statuses[index % 5],
  }));
  const teacher = {
    id: "a", name: "PROF AMINE", students: 99, paidStudents: 91, unpaidStudents: 8, solo: { students: 40, paid: 10000, teachers: 6000, gain: 4000 }, packs: { students: 51, paid: 35700, teachers: 22000, gain: 13700 }, salary: 13650, paidOut: 0, rates: [150],
    remaining: 13650, cost: 13650, overpaid: 0, isOwner: false,
  };
  const bytes = await teacherSheetPdf({ teacher, rows, today: "2026-12-24" });
  if (process.env.PDF_OUT) (await import("node:fs")).writeFileSync(process.env.PDF_OUT, bytes);
  expect(bytes.length).toBeGreaterThan(20000);

  // Une photo pour un élève sur deux, dont une illisible : le PDF sort quand même.
  const photo = new Uint8Array(await sharp(readFileSync("public/brand/logo-sm.png")).resize(120, 120).flatten({ background: "#fff" }).jpeg().toBuffer());
  const photos = new Map(rows.filter((_, index) => index % 2 === 0).map((row) => [row.studentId, new Uint8Array(photo)]));
  photos.set("1", new Uint8Array([1, 2, 3]));
  const illustrated = await teacherSheetPdf({ teacher, rows, today: "2026-12-24", photos });
  if (process.env.PDF_OUT) (await import("node:fs")).writeFileSync(`${process.env.PDF_OUT}.photos.pdf`, illustrated);
  expect(illustrated.length).toBeGreaterThan(bytes.length + photo.length);
});
