import { expect, it } from "vitest";
import { nextPayMonths, payState } from "./next-due";

it("dit si l'élève est en retard, bientôt ou tranquille", () => {
  expect(payState("2026-12-05", "2026-12-30")).toEqual({ tone: "late", days: 25 });
  expect(payState("2026-12-30", "2026-12-30")).toEqual({ tone: "soon", days: 0 });
  expect(payState("2027-01-05", "2026-12-30")).toEqual({ tone: "soon", days: 6 });
  expect(payState("2027-02-05", "2026-12-30")).toEqual({ tone: "ok", days: 37 });
});

it("propose deux mois à venir pour revenir payer", () => {
  const next = (month: string) => ({ date: `${month.slice(0, 8)}05`, month, dueDay: 5 });
  expect(nextPayMonths(next("2027-01-01"), "2026-12-30")).toEqual(["2027-01-01", "2027-02-01"]);
  expect(nextPayMonths(next("2027-02-01"), "2026-12-30")).toEqual(["2027-02-01", "2027-03-01"]);
  // Un mois déjà en retard : on ne propose pas une date passée.
  expect(nextPayMonths(next("2026-11-01"), "2026-12-30")).toEqual(["2027-01-01", "2027-02-01"]);
});
