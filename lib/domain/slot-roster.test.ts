import { expect, it } from "vitest";
import { CLASS_SLOTS } from "./class-slots";
import { schoolYearStart, slotRosters } from "./slot-roster";

const [G1, G2] = CLASS_SLOTS.map((slot) => slot.id);
const DEC = "2026-12-01", JAN = "2027-01-01";
const student = (id: string, active = true) => ({ id, name: id, phone: null, parentPhone: null, hasPhoto: false, active });
const svt = (studentId: string, startMonth = DEC, endMonth: string | null = null) => ({ studentId, levelCode: "2BAC", subjects: ["SVT"], startMonth, endMonth });
const member = (studentId: string, groupId = G1, joinedOn = "2026-12-05", leftOn: string | null = null) => ({ studentId, groupId, joinedOn, leftOn });
const bill = (studentId: string, month: string, paid: number) => ({ studentId, month, due: 250, paid });
const status = (result: ReturnType<typeof slotRosters>) =>
  result.rosters.map((roster) => roster.students.map((row) => `${row.id}:${row.status}`));

it("sépare payé, payé en partie et non payé", () => {
  const result = slotRosters({
    month: DEC, students: ["a", "b", "c", "d"].map((id) => student(id)), members: [member("a"), member("b"), member("c", G2)],
    enrollments: ["a", "b", "c", "d"].map((id) => svt(id)), installments: [bill("a", DEC, 250), bill("b", DEC, 100), bill("c", DEC, 0)],
  });
  expect(status(result)).toEqual([["a:paid", "b:paid"], ["c:unpaid"]]);
  expect(result.rosters[0]).toMatchObject({ paid: 2, unpaid: 0 });
  expect(result.withoutSlot).toBe(1);
});

it("retire l'élève sorti du centre ou qui ne suit plus la matière", () => {
  const base = {
    students: [student("reste"), student("parti", false), student("change")],
    members: [member("reste"), member("parti", G1, "2026-12-05", "2026-12-28"), member("change")],
    enrollments: [svt("reste"), svt("parti", DEC, DEC)],
  };
  expect(status(slotRosters({ ...base, month: DEC, installments: [bill("reste", DEC, 250), bill("parti", DEC, 250)] }))[0]).toEqual(["reste:paid"]);
  // Nouveau mois : personne n'a encore payé, même si les mensualités ne sont pas encore créées.
  expect(status(slotRosters({ ...base, month: JAN, installments: [] }))[0]).toEqual(["reste:unpaid"]);
  expect(status(slotRosters({ ...base, month: JAN, installments: [bill("reste", JAN, 250)] }))[0]).toEqual(["reste:paid"]);
});

it("ne montre l'élève que dans son dernier groupe", () => {
  const result = slotRosters({
    month: DEC, students: [student("a")], enrollments: [svt("a")], installments: [],
    members: [member("a", G1, "2026-12-01", "2026-12-10"), member("a", G2, "2026-12-10")],
  });
  expect(status(result)).toEqual([[], ["a:unpaid"]]);
});

it("n'accuse pas un inscrit de fin de mois, et oublie les départs de l'année passée", () => {
  const result = slotRosters({
    month: DEC, students: [student("tard"), student("avance"), student("ancien", false)], enrollments: [svt("tard", JAN), svt("avance", JAN)],
    members: [member("tard"), member("avance"), member("ancien", G1, "2026-01-01", "2026-06-30")], installments: [bill("tard", JAN, 0), bill("avance", JAN, 250)],
  });
  expect(status(result)[0]).toEqual(["avance:paid", "tard:next"]);
  expect([schoolYearStart("2026-12-01"), schoolYearStart("2027-01-01"), schoolYearStart("2027-09-01")]).toEqual(["2026-09-01", "2026-09-01", "2027-09-01"]);
});

it("montre l'élève gratuit sans le compter parmi les payés ni les impayés", () => {
  const result = slotRosters({ month: JAN, students: [student("libre"), student("a")], free: new Set(["libre"]), members: [member("libre"), member("a")], enrollments: [svt("a")], installments: [] });
  expect(status(result)[0]).toEqual(["a:unpaid", "libre:free"]);
  expect(result.rosters[0]).toMatchObject({ paid: 0, unpaid: 1 });
});
