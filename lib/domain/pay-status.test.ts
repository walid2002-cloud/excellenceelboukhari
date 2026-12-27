import { describe, expect, it } from "vitest";
import { followUps, monthBalance, splitAmount, type FollowUpInput } from "@/lib/domain/pay-status";

const month = "2026-12-01";
const plan = (amount: number) => [{ monthly_amount_dh: amount, start_month: "2026-12-01", end_month: null }];
const balance = (due: number, paid: number, dueDate: string, today = "2026-12-26", monthly = due, m = month) =>
  monthBalance({ month: m, today, installments: [{ due, paid, dueDate }], enrollments: plan(monthly) });
const student = (id: string, name: string, b: ReturnType<typeof balance>, more: FollowUpInput["months"] = []): FollowUpInput =>
  ({ id, name, levelId: "2BAC", months: [{ month, balance: b }, ...more] });

describe("monthBalance", () => {
  it("suit le prix réduit de l'élève, pas l'ancienne échéance", () => {
    expect(balance(700, 650, "2026-12-05", "2026-12-26", 650)).toMatchObject({ status: "paid", due: 650, remaining: 0 });
  });
  it("compte la différence comme une réduction, jamais comme un reste", () => {
    expect(balance(650, 350, "2026-12-05")).toMatchObject({ status: "paid", due: 350, remaining: 0, discount: 300 });
  });
  it("garde le reste d'un mois payé en avance pour une seule matière", () => {
    const result = monthBalance({ month: "2027-01-01", today: "2027-01-10", enrollments: plan(700),
      installments: [{ due: 700, paid: 250, dueDate: "2027-01-05", paidInMonth: false }] });
    expect(result).toMatchObject({ status: "overdue", remaining: 450, discount: 0 });
  });
  it("partage le montant donné entre les matières", () => {
    expect(splitAmount(450, [300, 150])).toEqual([300, 150]);
    expect(splitAmount(400, [300, 150])).toEqual([267, 133]);
    expect(splitAmount(700, [500, 250])).toEqual([467, 233]);
  });
  it("additionne les échéances du mois avant de comparer", () => {
    const result = monthBalance({ month, today: "2026-12-26", enrollments: plan(700), installments: [
      { due: 500, paid: 700, dueDate: "2026-12-05" }, { due: 200, paid: 0, dueDate: "2026-12-10" },
    ] });
    expect(result).toMatchObject({ status: "paid", remaining: 0 });
  });
  it("compte les jours de retard", () => {
    expect(balance(500, 0, "2026-12-05")).toMatchObject({ status: "overdue", remaining: 500, daysLate: 21 });
    expect(balance(500, 0, "2026-12-26")).toMatchObject({ status: "pending", daysLate: 0 });
  });
});

describe("followUps", () => {
  it("met chaque élève dans une seule liste", () => {
    const old = { month: "2026-11-01", balance: balance(250, 0, "2026-11-05", "2026-12-26", 250, "2026-11-01") };
    const result = followUps([
      student("paid", "Alami Salma", balance(500, 500, "2026-12-05")),
      student("five", "Bennani Omar", balance(500, 0, "2026-12-21")),
      student("six", "Chraibi Aya", balance(500, 0, "2026-12-20")),
      student("wait", "Daoudi Nour", balance(500, 0, "2026-12-28")),
      student("old", "Fikri Sara", balance(500, 500, "2026-12-05"), [old]),
      student("ok", "Saif Eddine Rharouaby", balance(700, 700, "2026-12-05")),
      student("twin", "Rharouaby Saif Eddine", balance(700, 0, "2026-12-05")),
    ], month, 5);
    expect(Object.fromEntries([...result].map(([id, row]) => [id, row.kind]))).toEqual({
      paid: "paid", five: "late", six: "gone", wait: "waiting", old: "paid", ok: "paid", twin: "double",
    });
    expect(result.get("twin")?.twinId).toBe("ok");
  });
});
