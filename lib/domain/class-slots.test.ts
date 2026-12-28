import { expect, it } from "vitest";
import { computeTeacherShares, resolveAssignments } from "./billing";
import { CLASS_SLOTS, canBeFree, freeSubject, mainGroupId, missingSlotSubject, slotsFor } from "./class-slots";

const main = { id: "svt", groupId: "svt", groupName: "SVT", teacherId: "el", teacherName: "El", levelCode: "2BAC", subjectCode: "SVT" };

it("propose le groupe 1 et le groupe 2 seulement en SVT de 2BAC", () => {
  expect(slotsFor("2BAC", ["MATH", "SVT"]).map((slot) => [slot.number, slot.start])).toEqual([[1, "18:30"], [2, "20:00"]]);
  expect(slotsFor("2BAC", ["MATH"])).toEqual([]);
  expect(slotsFor("3AC", ["SVT"])).toEqual([]);
});

it("ne change pas la paie du prof, même si l'élève change de groupe dans le mois", () => {
  const other = { ...main, id: "svt3", groupId: "svt3", levelCode: "3AC" };
  expect(mainGroupId("svt3", [main, other])).toBe("svt3");
  const explicit = [main.id, ...CLASS_SLOTS.map((slot) => slot.id)].map((id) => {
    expect(mainGroupId(id, [other, main])).toBe("svt");
    return { ...main, studentId: "s" };
  });
  const enrollment = { enrollmentId: "e", studentId: "s", studentName: "S", levelCode: "2BAC", planName: "SVT", subjects: [{ code: "SVT", name: "SVT" }], amountDue: 250, amountPaid: 250 };
  const lines = computeTeacherShares([enrollment], resolveAssignments([enrollment], explicit, [main, other]), [{ levelCode: "2BAC", subjectCode: "SVT", amount: 150, configured: true }], "on_full_payment");
  expect(lines.map((line) => [line.teacherId, line.payable])).toEqual([["el", 150]]);
});

it("dit à l'élève de 2BAC sans SVT pourquoi il n'a pas de groupe", () => {
  expect(missingSlotSubject("2BAC", ["MATH", "PC"])).toBe("SVT");
  expect(missingSlotSubject("2BAC", ["SVT"])).toBeNull();
  expect(missingSlotSubject("1BAC", ["FR"])).toBeNull();
});

it("gratuit : seulement la SVT de 2BAC, sans inscription payante", () => {
  expect(canBeFree("2BAC", ["SVT"])).toBe(true);
  expect(canBeFree("2BAC", ["MATH"])).toBe(false);
  expect(canBeFree("2BAC", ["SVT", "MATH"])).toBe(false);
  expect(canBeFree("1BAC", ["SVT"])).toBe(false);
  expect(freeSubject({ levelCode: "2BAC", enrollments: 0, inClass: true })).toBe("SVT");
  expect(freeSubject({ levelCode: "2BAC", enrollments: 1, inClass: true })).toBeNull();
  expect(freeSubject({ levelCode: "2BAC", enrollments: 0, inClass: false })).toBeNull();
});
