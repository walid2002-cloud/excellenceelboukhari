import { describe, expect, it } from "vitest";
import { computeSimpleOverview, studentsInDarija } from "./simple-overview";

const base = { day: "2026-12-23", month: "2026-12-01", monthEnd: "2026-12-31", entries: [], expenses: [], teachers: [] };

describe("page en darija", () => {
  it("sépare le jour et le mois", () => {
    const result = computeSimpleOverview({
      ...base,
      entries: [
        { amount: 300, paidOn: "2026-12-23" },
        { amount: 200, paidOn: "2026-12-01" },
        { amount: 999, paidOn: "2026-11-30" },
      ],
      expenses: [
        { amount: 50, paidOn: "2026-12-23", categoryCode: "other" },
        { amount: 70, paidOn: "2026-12-31", categoryCode: null },
      ],
    });
    expect(result.day).toEqual({ in: 300, out: 50 });
    expect(result.month).toEqual({ in: 500, out: 120 });
  });

  it("garde le jour choisi même s'il est hors du mois affiché", () => {
    const result = computeSimpleOverview({ ...base, day: "2027-01-02", entries: [{ amount: 400, paidOn: "2027-01-02" }] });
    expect(result.day.in).toBe(400);
    expect(result.month.in).toBe(0);
  });

  it("ne compte un salaire saisi en charge que chez le prof", () => {
    const result = computeSimpleOverview({
      ...base,
      expenses: [
        { amount: 1000, paidOn: "2026-12-23", categoryCode: "salaries" },
        { amount: 250, paidOn: "2026-12-23", categoryCode: "other" },
      ],
      teachers: [{ id: "a", name: "A", students: 5, salary: 1500, payouts: 200, charges: 1000 }],
    });
    expect(result.day.out).toBe(250);
    expect(result.month.out).toBe(250);
    expect(result.teachers).toEqual([{ id: "a", name: "A", students: 5, salary: 1500, received: 1200 }]);
    expect(result.received).toBe(1200);
  });

  it("écrit le nombre d'élèves correctement", () => {
    expect([0, 1, 2, 10, 11, 78].map(studentsInDarija)).toEqual([
      "حتى تلميذ", "تلميذ واحد", "جوج تلامذ", "10 تلامذ", "11 تلميذ", "78 تلميذ",
    ]);
  });
});
