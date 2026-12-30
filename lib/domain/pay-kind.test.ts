import { describe, expect, it } from "vitest";
import { dayInMonth, moneyMonth, monthForNew } from "./money-month";
import { nextDue } from "./next-due";
import { defaultNextDue, isPayKind, keepsRest, payNote, proposedAmount, readPayNote, withRest } from "./pay-kind";

describe("type de paiement", () => {
  it("garde le type et la suite dans la note", () => {
    expect(readPayNote(payNote("mois", false))).toEqual({ kind: "mois", settles: true });
    expect(readPayNote(payNote("demi", true, "sa sœur"))).toEqual({ kind: "demi", settles: false });
    expect(payNote("demi", true, "sa sœur")).toBe("½ mois + reste · sa sœur");
    expect(readPayNote("payé par son père")).toBeNull();
    expect(readPayNote("Moisson")).toBeNull();
    expect(readPayNote(null)).toBeNull();
    expect(withRest("Mois · ok")).toBe("Mois + reste · ok");
    expect(readPayNote(withRest("ancienne note"))?.settles).toBe(false);
  });
  it("propose la prochaine date", () => {
    const base = { month: "2026-12-01", dueDay: 5 };
    expect(defaultNextDue({ ...base, kind: "mois", paidOn: "2026-12-28" })).toBe("2027-01-05");
    expect(defaultNextDue({ ...base, kind: "demi", paidOn: "2026-12-05" })).toBe("2026-12-20");
    expect(defaultNextDue({ ...base, kind: "demi", paidOn: "2026-12-20" })).toBe("2027-01-05");
    expect(defaultNextDue({ ...base, kind: "avance", paidOn: "2026-12-28" })).toBe("2027-01-04");
    // Inscrit aujourd'hui, compté sur janvier : il revient en février.
    expect(defaultNextDue({ kind: "mois", month: "2027-01-01", paidOn: "2026-12-30", dueDay: 5 })).toBe("2027-02-05");
  });
  it("ne garde un reste que s'il revient dans le même mois", () => {
    expect(keepsRest("semaine", "2026-12-01", "2026-12-20")).toBe(true);
    expect(keepsRest("semaine", "2026-12-01", "2027-01-05")).toBe(false);
    expect(keepsRest("avance", "2026-12-01", "2027-01-05")).toBe(true);
    expect(keepsRest("mois", "2026-12-01", "2026-12-20")).toBe(false);
    expect(proposedAmount("demi", 250)).toBe(125);
    expect(proposedAmount("semaine", 250)).toBeNull();
  });
});

describe("mois de l'argent", () => {
  it("suit le mois choisi, sauf l'ancien argent qui ne bouge pas", () => {
    expect(moneyMonth("2026-12-28", "2027-01-01")).toBe("2027-01-01");
    expect(moneyMonth("2026-11-28", "2026-12-01")).toBe("2026-11-01");
    expect(moneyMonth("2026-12-05", "2026-11-01")).toBe("2026-12-01");
    expect(moneyMonth("2027-01-03", "2026-12-01")).toBe("2026-12-01");
    expect(dayInMonth("2026-12-28", "2027-01-01", "2027-01-31")).toBe("2027-01-01");
  });
});

describe("prochaine date", () => {
  const balance = (remaining: number, dueDate: string) => ({ remaining, dueDate, paid: 0, due: 0, discount: 0, status: "pending" }) as never;
  const plan = [{ monthly_amount_dh: 200, start_month: "2026-10-01", end_month: null }];
  it("prend le mois pas soldé, sinon le mois après le dernier", () => {
    expect(nextDue([{ month: "2026-12-01", balance: balance(100, "2026-12-20") }], plan, 5)).toEqual({ date: "2026-12-20", month: "2026-12-01", dueDay: 5 });
    expect(nextDue([{ month: "2027-01-01", balance: balance(0, "2027-01-05") }], plan, 5)).toEqual({ date: "2027-02-05", month: "2027-02-01", dueDay: 5 });
    expect(nextDue([{ month: "2026-12-01", balance: balance(0, "2026-12-05") }], [{ ...plan[0], end_month: "2026-12-01" }], 5)).toBeNull();
  });
});

it("propose le mois suivant à partir du 22", () => {
  expect(monthForNew("2026-12-21", "2026-12-01")).toBe("2026-12-01");
  expect(monthForNew("2026-12-22", "2026-12-01")).toBe("2027-01-01");
  expect(monthForNew("2026-12-30", "2027-01-01")).toBe("2027-01-01");
  expect(monthForNew("2027-01-22", "2027-01-01")).toBe("2027-02-01");
});

it("ne propose pas de demi-mois", () => {
  expect(isPayKind("demi")).toBe(false);
  expect(["mois", "dix", "semaine", "avance"].every(isPayKind)).toBe(true);
});
