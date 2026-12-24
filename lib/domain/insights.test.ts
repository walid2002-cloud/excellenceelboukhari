import { describe, expect, it } from "vitest";
import { barSize, moneyTrend } from "@/lib/domain/insights";

const nov = { month: "2026-11-01", rows: [{ amount: 100, paidOn: "2026-11-05" }, { amount: 300, paidOn: "2026-11-28" }] };
const dec = { month: "2026-12-01", rows: [{ amount: 200, paidOn: "2026-12-07" }, { amount: 50, paidOn: "2026-12-08" }, { amount: 70, paidOn: "2026-12-31" }] };

describe("moneyTrend", () => {
  it("compare le mois en cours au même jour du mois d'avant", () => {
    const trend = moneyTrend([nov, dec], "2026-12-10");
    expect(trend.previousAmount).toBe(100);
    expect(trend.untilDay).toBe(10);
  });
  it("compare un mois terminé au mois d'avant entier", () => {
    expect(moneyTrend([nov, dec], "2027-01-10")).toMatchObject({ previousAmount: 400, untilDay: null });
  });
  it("range chaque paiement dans une seule tranche, jusqu'au dernier jour", () => {
    expect(moneyTrend([nov, dec], "2027-01-10").weeks.map((week) => week.amount)).toEqual([200, 50, 0, 70]);
  });
  it("enlève les mois vides du début seulement", () => {
    const empty = (month: string) => ({ month, rows: [] });
    expect(moneyTrend([empty("2026-09-01"), nov, dec], "2026-12-10").months.map((m) => m.amount)).toEqual([400, 320]);
    expect(moneyTrend([empty("2026-11-01"), empty("2026-12-01")], "2026-12-10").months).toEqual([]);
  });
});

describe("barSize", () => {
  it("garde une petite valeur visible et zéro vide", () => {
    expect([barSize(0, 100), barSize(1, 1000), barSize(100, 100), barSize(5, 0)]).toEqual([0, 4, 100, 0]);
  });
});
