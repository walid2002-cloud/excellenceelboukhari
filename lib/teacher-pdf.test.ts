import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { expect, it } from "vitest";
import type { ShareLine } from "./domain/billing";
import { teacherPdf, teacherPdfSections } from "./teacher-pdf";

const line = (index: number, over: Partial<ShareLine> = {}): ShareLine => ({
  teacherId: "a", teacherName: "PROF AMINE", studentId: String(index), studentName: ["فاطمة الزهراء بنعلي", "Été Zoé", "Un Nom Vraiment Très Très Long"][index % 3],
  groupId: "g", groupName: "G", subjectCode: "MATH", subjectName: "Mathématiques", levelCode: index % 4 ? "2BAC" : "1BAC", planName: "", studentPaid: index % 5 !== 0,
  calculated: 150, payable: index % 5 ? 150 : 0, amountDue: 700, amountPaid: index % 5 ? 700 : 0, missingRule: false, unassigned: false, ...over,
});

it("range chaque élève une seule fois par matière et garde le total du salaire", () => {
  const lines = [...Array.from({ length: 20 }, (_, index) => line(index)), line(1, { subjectCode: "PC", payable: 100 }), line(2)];
  const sections = teacherPdfSections(lines);
  expect(sections).toHaveLength(3);
  const shares = sections.flatMap((section) => section.students.map((student) => student.share));
  expect(shares.reduce((sum, value) => sum + value, 0)).toBe(lines.reduce((sum, item) => sum + item.payable, 0));
  // Les élèves 0, 5, 10 et 15 n'ont pas payé : ils ne sont pas dans le PDF.
  expect(sections.flatMap((section) => section.students.map((student) => student.id)).filter((id) => Number(id) % 5 === 0)).toEqual([]);
  for (const section of sections) expect(new Set(section.students.map((student) => student.id)).size).toBe(section.students.length);
});

it("sort avec des photos, sans photo, avec une photo illisible et sans élève", async () => {
  const photo = new Uint8Array(await sharp(readFileSync("public/brand/logo-sm.png")).resize(120, 120).flatten({ background: "#fff" }).jpeg().toBuffer());
  const lines = Array.from({ length: 90 }, (_, index) => line(index));
  const photos = new Map([["2", photo], ["3", new Uint8Array([1, 2, 3])]]);
  const bytes = await teacherPdf({ name: "PROF AMINE", month: "2026-12-01", lines, given: 1000, photos });
  if (process.env.PDF_OUT) (await import("node:fs")).writeFileSync(process.env.PDF_OUT, bytes);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(2);
  expect((await PDFDocument.load(await teacherPdf({ name: "أستاذ", month: "2026-12-01", lines: [] }))).getPageCount()).toBe(1);
});
