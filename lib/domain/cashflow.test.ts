import { describe, expect, it } from "vitest";
import { cashBalance, expenseRemaining, monthResult } from "@/lib/domain/cashflow";

describe("cashBalance", () => {
  it("700 encaissés, 450 versés, 40 charges payées → 210", () => {
    expect(cashBalance(700, 450, 40)).toBe(210);
    expect(expenseRemaining(100, 40)).toBe(60);
  });

  it("700 encaissés, 0 versé, 40 charges payées → 660", () => {
    expect(cashBalance(700, 0, 40)).toBe(660);
  });
});

describe("monthResult", () => {
  it("ne compte pas deux fois un salaire saisi dans les charges", () => {
    // 10 000 encaissés, 6 000 de paie dont 2 000 déjà saisis dans les charges, 1 000 de loyer.
    expect(monthResult({ collected: 10000, salaries: 6000, allCharges: 3000, salaryCharges: 2000, unassignedSalaries: 0 }))
      .toEqual({ recettes: 10000, salaires: 6000, charges: 1000, net: 3000 });
  });
  it("garde un salaire qui n'est relié à aucun prof", () => {
    expect(monthResult({ collected: 10000, salaries: 6000, allCharges: 3500, salaryCharges: 2500, unassignedSalaries: 500 }))
      .toEqual({ recettes: 10000, salaires: 6500, charges: 1000, net: 2500 });
  });
});
