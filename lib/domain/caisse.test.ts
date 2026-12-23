import { describe, expect, it } from "vitest";
import { computeCaisse, shiftDay, type CaisseEntry, type CaisseExpense, type CaissePayout } from "@/lib/domain/caisse";

const entry = (amount: number, paidOn: string, studentId = "s1", voided = false): CaisseEntry => ({ amount, paidOn, studentId, voided });
const expense = (amount: number, paidOn: string, categoryCode = "other", voided = false): CaisseExpense => ({ amount, paidOn, categoryCode, voided });
const payout = (amount: number, paidOn: string, voided = false): CaissePayout => ({ amount, paidOn, voided });
const run = (today: string, entries: CaisseEntry[], expenses: CaisseExpense[] = [], payouts: CaissePayout[] = []) =>
  computeCaisse({ today, entries, expenses, payouts, start: "2026-12-01", opening: 0 });

describe("computeCaisse", () => {
  it("aujourd'hui : 1000 entrés, 200 de charge et 300 de salaire → reste 500", () => {
    const { today } = run(
      "2026-12-23",
      [entry(600, "2026-12-23"), entry(400, "2026-12-23", "s2"), entry(5000, "2026-12-22")],
      [expense(200, "2026-12-23")],
      [payout(300, "2026-12-23")],
    );
    expect(today).toEqual({ entrees: 1000, sorties: 500, reste: 500 });
  });

  it("un salaire saisi dans les charges n'est déduit qu'une fois", () => {
    const { period } = run(
      "2026-12-23",
      [entry(10000, "2026-12-05")],
      [expense(1000, "2026-12-06"), expense(3000, "2026-12-07", "salaries")],
      [payout(2000, "2026-12-08")],
    );
    expect(period.sorties).toBe(1000);
    expect(period.salaires).toBe(5000);
    expect(period.benefice).toBe(4000);
    expect(period.caisse).toBe(4000);
  });

  it("ignore les opérations annulées, futures et celles d'avant le départ", () => {
    const { period } = run(
      "2026-12-23",
      [entry(500, "2026-12-10"), entry(900, "2026-12-10", "s2", true), entry(700, "2026-11-30", "s3"), entry(800, "2026-12-24", "s4")],
      [expense(100, "2026-12-11"), expense(50, "2026-12-11", "other", true), expense(60, "2026-12-25")],
      [payout(40, "2026-12-12", true)],
    );
    expect(period).toMatchObject({ entrees: 500, sorties: 100, salaires: 0, benefice: 400, caisse: 400, elevesPayes: 1 });
  });

  it("compte exactement 30 jours, alors que la caisse garde tout l'historique", () => {
    const { period } = run("2027-01-31", [entry(100, "2027-01-01"), entry(200, "2027-01-02", "s2"), entry(300, "2027-01-31", "s3")]);
    expect(period.from).toBe("2027-01-02");
    expect(period.entrees).toBe(500);
    expect(period.elevesPayes).toBe(2);
    expect(period.caisse).toBe(600);
  });

  it("compte une seule fois un élève qui paie plusieurs fois", () => {
    expect(run("2026-12-23", [entry(100, "2026-12-02"), entry(100, "2026-12-20"), entry(100, "2026-12-20", "s2")]).period.elevesPayes).toBe(2);
  });

  it("ajoute le fond de départ à la caisse, pas au bénéfice", () => {
    const { period } = computeCaisse({ today: "2026-12-23", entries: [entry(100, "2026-12-02")], expenses: [], payouts: [], start: "2026-12-01", opening: 1500 });
    expect(period.caisse).toBe(1600);
    expect(period.benefice).toBe(100);
  });

  it("change bien de mois et d'année", () => {
    expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDay("2026-12-23", -29)).toBe("2026-11-24");
  });
});

describe("journée marocaine", () => {
  // Le Maroc est passé définitivement à UTC+0 le 20 septembre 2026 (tzdata 2026c ou plus récent).
  it("depuis le 20 septembre 2026, le jour change à minuit UTC", async () => {
    const { todayInCasablanca } = await import("@/lib/dates");
    expect(todayInCasablanca(new Date("2026-12-23T00:22:46Z"))).toBe("2026-12-23");
    expect(todayInCasablanca(new Date("2026-12-22T23:59:59Z"))).toBe("2026-12-22");
    expect(todayInCasablanca(new Date("2026-12-23T00:00:00Z"))).toBe("2026-12-23");
  });

  it("avant le 20 septembre 2026 (UTC+1), le jour changeait à 23:00 UTC", async () => {
    const { todayInCasablanca } = await import("@/lib/dates");
    expect(todayInCasablanca(new Date("2026-07-22T22:59:59Z"))).toBe("2026-07-22");
    expect(todayInCasablanca(new Date("2026-07-22T23:00:00Z"))).toBe("2026-07-23");
  });

  it("une date choisie n'est jamais décalée ni dans le futur", async () => {
    const { pastOrToday } = await import("@/lib/dates");
    expect(pastOrToday("2026-12-22", "2026-12-23")).toBe("2026-12-22");
    expect(pastOrToday("2026-12-23", "2026-12-23")).toBe("2026-12-23");
    expect(pastOrToday("2026-12-24", "2026-12-23")).toBe("2026-12-23");
    expect(pastOrToday("", "2026-12-23")).toBe("2026-12-23");
    expect(pastOrToday("22/12/2026", "2026-12-23")).toBe("2026-12-23");
    expect(pastOrToday(null, "2026-12-23")).toBe("2026-12-23");
  });

  it("une charge d'hier ne compte qu'hier ; aujourd'hui repart de zéro", () => {
    const expenses = [{ amount: 250, paidOn: "2026-12-22", voided: false, categoryCode: "other" }];
    const today = computeCaisse({ today: "2026-12-23", entries: [], expenses, payouts: [] });
    const yesterday = computeCaisse({ today: "2026-12-22", entries: [], expenses, payouts: [] });
    expect(today.today).toEqual({ entrees: 0, sorties: 0, reste: 0 });
    expect(yesterday.today).toEqual({ entrees: 0, sorties: 250, reste: -250 });
    expect(today.period.sorties).toBe(250);
  });
});
