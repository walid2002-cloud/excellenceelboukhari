import { describe, expect, it } from "vitest";
import { firstMonthAmount, prorationFor } from "./proration";

describe("prorationFor", () => {
  it.each([
    ["2026-12-01", "full", "2026-12-01"],
    ["2026-12-03", "full", "2026-12-01"],
    ["2026-12-14", "full", "2026-12-01"],
    ["2026-12-15", "half", "2026-12-01"],
    ["2026-12-20", "half", "2026-12-01"],
    ["2026-12-25", "half", "2026-12-01"],
    ["2026-12-26", "two_months", "2027-01-01"],
    ["2026-12-31", "two_months", "2027-01-01"],
    ["2026-11-30", "two_months", "2026-12-01"],
    ["2027-02-28", "two_months", "2027-03-01"],
  ])("%s → %s (facturé à partir de %s)", (date, rule, billed) => {
    const p = prorationFor(date);
    expect(p.rule).toBe(rule);
    expect(p.billedMonth).toBe(billed);
  });

  it("couvre deux mois après le 25, y compris le passage à l'année suivante", () => {
    expect(prorationFor("2026-12-31").coveredMonths).toEqual(["2026-12-01", "2027-01-01"]);
  });

  it("arrondit comme la base", () => {
    expect(firstMonthAmount(250, prorationFor("2026-12-20"))).toBe(125);
    expect(firstMonthAmount(175, prorationFor("2026-12-20"))).toBe(88);
    expect(firstMonthAmount(500, prorationFor("2026-12-10"))).toBe(500);
    expect(firstMonthAmount(500, prorationFor("2026-12-28"))).toBe(500);
  });
});
