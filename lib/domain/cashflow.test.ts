import { describe, expect, it } from "vitest";
import { cashBalance, expenseRemaining } from "@/lib/domain/cashflow";

describe("cashBalance", () => {
  it("700 encaissés, 450 versés, 40 charges payées → 210", () => {
    expect(cashBalance(700, 450, 40)).toBe(210);
    expect(expenseRemaining(100, 40)).toBe(60);
  });

  it("700 encaissés, 0 versé, 40 charges payées → 660", () => {
    expect(cashBalance(700, 0, 40)).toBe(660);
  });
});
