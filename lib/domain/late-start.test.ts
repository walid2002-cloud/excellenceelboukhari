import { expect, it } from "vitest";
import { startsLateIn } from "./late-start";

it("compte dans le mois du paiement l'élève inscrit à partir du 26, depuis décembre 2026", () => {
  expect(startsLateIn("2026-12-27", "2026-12-01")).toBe(true);
  expect(startsLateIn("2026-12-26", "2026-12-01")).toBe(true);
  expect(startsLateIn("2026-12-25", "2026-12-01")).toBe(false);
  expect(startsLateIn("2026-12-27", "2027-01-01")).toBe(false);
  expect(startsLateIn("2026-11-28", "2026-11-01")).toBe(false);
});
