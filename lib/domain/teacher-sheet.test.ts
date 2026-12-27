import { expect, it } from "vitest";
import type { ShareLine } from "./billing";
import { attributeRevenue } from "./simple-overview";
import { shortStudents, teacherSheetRows, type SheetRow } from "./teacher-sheet";

const line = (studentId: string, studentPaid: boolean): ShareLine => ({
  teacherId: "mohcine", teacherName: "M", studentId, studentName: studentId, studentPaid, groupId: null, groupName: null,
  subjectCode: "FR", subjectName: "Français", levelCode: "1BAC", planName: "", calculated: 200, payable: studentPaid ? 200 : 0,
  amountDue: 300, amountPaid: studentPaid ? 300 : 0, missingRule: false, unassigned: false,
});

it("détaille les élèves d'un prof, avec le même total que la page", () => {
  const pay = (studentId: string, amount: number, subjects: string[], periodMonth = "2026-12-01") =>
    ({ studentId, name: studentId, amount, subjects, periodMonth, levelCode: "1BAC" });
  const payments = [
    pay("seul", 300, ["FR"]),
    pay("pack", 400, ["FR", "MATH", "PC"]), pay("pack", 300, ["FR", "MATH", "PC"]),
    pay("moitie", 100, ["FR"]),
    pay("ancien", 300, ["FR"], "2026-11-01"),
    pay("maths", 250, ["MATH"]),
  ];
  const { byTeacher, parts } = attributeRevenue({
    payments,
    singlePrice: new Map([["1BAC:FR", 300], ["1BAC:MATH", 250], ["1BAC:PC", 200]]),
    teacherFor: (_, subject) => (subject === "FR" ? "mohcine" : "autre"),
  });
  const rows = teacherSheetRows({
    teacherId: "mohcine", payments, parts,
    lines: [line("seul", true), line("pack", true), line("avance", true), line("moitie", false), line("rien", false), { ...line("x", true), teacherId: "autre" }],
  });
  expect(rows.map((row) => [row.studentId, row.status, row.paid, row.counted, row.salary])).toEqual([
    ["avance", "early", 0, 0, 200],
    ["pack", "paid", 700, 280, 200],
    ["seul", "paid", 300, 300, 200],
    ["moitie", "partial", 100, 100, 0],
    ["rien", "unpaid", 0, 0, 0],
    ["ancien", "other", 300, 300, 0],
  ]);
  expect(rows.reduce((sum, row) => sum + row.counted, 0)).toBe(byTeacher.get("mohcine"));
});

it("nomme les élèves qui ont fait entrer moins que la part du prof", () => {
  const row = (studentId: string, counted: number, salary: number, status: SheetRow["status"] = "paid"): SheetRow =>
    ({ studentId, name: studentId, levels: [], subjects: [], paid: counted, counted, salary, status });
  const found = shortStudents([row("juste", 200, 200), row("bien", 300, 200), row("avance", 0, 200, "early"), row("moins", 150, 200), row("impaye", 0, 0, "unpaid"), row("pack", 117, 200)]);
  expect(found.map((item) => [item.name, item.missing, item.early])).toEqual([["pack", 83, false], ["moins", 50, false], ["avance", 200, true]]);
});
