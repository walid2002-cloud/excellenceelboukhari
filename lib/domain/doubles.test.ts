import { expect, it } from "vitest";
import { doubleStudents, type PaidRecord } from "./doubles";

const record = (studentId: string, over: Partial<PaidRecord> = {}): PaidRecord => ({
  studentId, name: "Wasia Hemadi", levelId: "1", levelCode: "1BAC", active: false, createdAt: studentId, paymentId: `p-${studentId}`, amount: 550, paidOn: "2026-12-27", ...over,
});

it("garde la fiche ouverte et compte l'argent en trop", () => {
  const [found, ...rest] = doubleStudents([record("a"), record("b", { active: true, name: "hemadi  Wasia" }), record("c")]);
  expect(rest).toEqual([]);
  expect(found).toMatchObject({ keepId: "b", times: 3, extra: 1100 });
  expect(found.extras.flatMap((item) => item.paymentIds)).toEqual(["p-a", "p-c"]);
});

it("ne touche pas à deux élèves différents ni à deux paiements de la même fiche", () => {
  expect(doubleStudents([
    record("a"), record("b", { amount: 300 }), record("c", { paidOn: "2026-12-26" }), record("d", { levelId: "2" }), record("e", { name: "Sara Hemadi" }), record("a", { paymentId: "p-a2" }),
  ])).toEqual([]);
});
