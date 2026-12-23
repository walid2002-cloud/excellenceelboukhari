import { expect, it } from "vitest";
import { expenseDay } from "./dates";

it("conserve la date de la charge choisie par l'admin", () => {
  expect(expenseDay("2026-12-22", "2026-12-23")).toBe("2026-12-22");
  expect(expenseDay("2026-12-23", "2026-12-23")).toBe("2026-12-23");
  expect(expenseDay("2026-12-31", "2027-01-01")).toBe("2026-12-31");
});

it("ne remplace pas une date absente, invalide ou future par aujourd'hui", () => {
  for (const raw of [null, "", "2026-02-30", "23/12/2026", "2026-12-24"]) {
    expect(expenseDay(raw, "2026-12-23")).toBeNull();
  }
});
