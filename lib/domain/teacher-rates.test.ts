import { expect, it } from "vitest";
import { computeTeacherShares } from "./billing";
import { salaryBreakdown } from "./simple-overview";

/** Liste donnée par le centre : part fixe du prof par élève, que l'élève prenne une matière ou un pack. */
const RATES: Record<string, Record<string, [string, number]>> = {
  "2BAC": { MATH: ["Amine", 150], PC: ["Ayoub", 150], SVT: ["Elboukhari", 150] },
  "1BAC": { FR: ["Mohcine", 200], MATH: ["Lamine", 150], PC: ["Raziki", 100], HG: ["Nebrassi", 85], EI: ["Souhaib", 100] },
  TCS: { MATH: ["Anouar", 100], PC: ["Anouar", 100] },
  "3AC": { MATH: ["Hicham", 100], PC: ["Raziki", 75], FR: ["Balzioui", 85], SVT: ["Meryam", 75] },
};

it("paie la même part au prof pour toutes les combinaisons de matières", () => {
  let checked = 0;
  for (const [levelCode, subjects] of Object.entries(RATES)) {
    const codes = Object.keys(subjects);
    const rules = codes.map((subjectCode) => ({ levelCode, subjectCode, amount: subjects[subjectCode][1], configured: true }));
    for (let mask = 1; mask < 1 << codes.length; mask++) {
      const taken = codes.filter((_, index) => mask & (1 << index));
      const lines = computeTeacherShares(
        [{ enrollmentId: "e", studentId: "s", studentName: "S", levelCode, planName: "Pack", amountDue: 500, amountPaid: 500, subjects: taken.map((code) => ({ code, name: code })) }],
        taken.map((subjectCode) => ({ studentId: "s", subjectCode, levelCode, teacherId: subjects[subjectCode][0], teacherName: subjects[subjectCode][0], groupId: subjectCode, groupName: subjectCode })),
        rules, "on_full_payment",
      );
      expect(lines.map((line) => [line.teacherName, line.payable])).toEqual(taken.map((code) => subjects[code]));
      checked += lines.length;
    }
  }
  expect(checked).toBeGreaterThan(100);
});

it("explique le salaire avec le niveau : un tarif fixe par niveau", () => {
  const lines = (levelCode: string, count: number, payable: number, from = 0) =>
    Array.from({ length: count }, (_, index) => ({ studentId: `${levelCode}${from + index}`, levelCode, payable }));
  // Raziki : 100 DH en 1BAC, 75 DH en 3AC.
  expect(salaryBreakdown([...lines("3AC", 10, 75), ...lines("1BAC", 18, 100), ...lines("1BAC", 1, 0, 18)]))
    .toEqual([{ levelCode: "3AC", rate: 75, count: 10 }, { levelCode: "1BAC", rate: 100, count: 18 }]);
  // Anouar : maths + physique pour 4 élèves, maths seules pour 2 autres.
  expect(salaryBreakdown([...lines("TCS", 6, 100), ...lines("TCS", 4, 100)]))
    .toEqual([{ levelCode: "TCS", rate: 200, count: 4 }, { levelCode: "TCS", rate: 100, count: 2 }]);
});
