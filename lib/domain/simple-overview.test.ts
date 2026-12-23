import { describe, expect, it } from "vitest";
import { chargesByDay, combinedGain, gainForOwner, overviewCharges, attributeRevenue, computeSimpleOverview, splitAmount, studentsInDarija, type TeacherInput } from "./simple-overview";

const base = {
  day: "2026-12-23", month: "2026-12-01", monthTo: "2026-12-23",
  entries: [], expenses: [], teachers: [], unattributed: 0, unassignedSalaries: 0, ownerId: "owner",
};
const prof = (over: Partial<TeacherInput>): TeacherInput => ({
  id: "p", name: "P", students: 0, paidStudents: 0, revenue: 0, salary: 0, paidOut: 0, rates: [100], ...over,
});

describe("charges du centre → carte « خرجو »", () => {
  type Ledger = { amount: number; paidOn: string; voided: boolean }[];
  const view = (ledger: Ledger, today: string, yesterday: string) => {
    const expenses = ledger.filter((p) => !p.voided).map((p) => ({ amount: p.amount, paidOn: p.paidOn, categoryCode: "other" }));
    const at = (day: string) =>
      computeSimpleOverview({ ...base, day, monthTo: today, entries: [{ amount: 1000, paidOn: "2026-12-05" }], expenses });
    const now = at(today);
    return { today: now.day.out, yesterday: at(yesterday).day.out, month: now.month.out, left: now.month.left, profit: now.net.profit };
  };

  it("suit l'exemple : ajout le 22, rien le 23, puis ajout, modification et suppression le 23", () => {
    const ledger: Ledger = [{ amount: 250, paidOn: "2026-12-22", voided: false }];
    expect(view(ledger, "2026-12-22", "2026-12-21")).toMatchObject({ today: 250, month: 250 });
    expect(view(ledger, "2026-12-23", "2026-12-22")).toEqual({ today: 0, yesterday: 250, month: 250, left: 750, profit: 750 });

    ledger.push({ amount: 150, paidOn: "2026-12-23", voided: false });
    expect(view(ledger, "2026-12-23", "2026-12-22")).toEqual({ today: 150, yesterday: 250, month: 400, left: 600, profit: 600 });

    ledger[1].voided = true;
    ledger.push({ amount: 200, paidOn: "2026-12-23", voided: false });
    expect(view(ledger, "2026-12-23", "2026-12-22")).toEqual({ today: 200, yesterday: 250, month: 450, left: 550, profit: 550 });

    ledger[2].voided = true;
    ledger.push({ amount: 200, paidOn: "2026-12-22", voided: false });
    expect(view(ledger, "2026-12-23", "2026-12-22")).toEqual({ today: 0, yesterday: 450, month: 450, left: 550, profit: 550 });

    ledger[3].voided = true;
    expect(view(ledger, "2026-12-23", "2026-12-22")).toEqual({ today: 0, yesterday: 250, month: 250, left: 750, profit: 750 });
  });
});

describe("page en darija : jour et mois", () => {
  it.each([
    [29002, 0, 29002],
    [5000, 700, 4300],
    [0, 250, -250],
    [0, 0, 0],
  ])("entrées %i, sorties %i → reste %i", (inn, out, left) => {
    const result = computeSimpleOverview({
      ...base,
      entries: inn ? [{ amount: inn, paidOn: "2026-12-23" }] : [],
      expenses: out ? [{ amount: out, paidOn: "2026-12-23", categoryCode: "other" }] : [],
    });
    expect(result.day).toEqual({ in: inn, out, left });
  });

  it("le mois va du 1er jusqu'à aujourd'hui, hors salaires", () => {
    const result = computeSimpleOverview({
      ...base,
      day: "2026-12-22",
      entries: [
        { amount: 98000, paidOn: "2026-12-01" },
        { amount: 650, paidOn: "2026-12-22" },
        { amount: 500, paidOn: "2026-11-30" },
        { amount: 400, paidOn: "2026-12-24" },
      ],
      expenses: [
        { amount: 14740, paidOn: "2026-12-10", categoryCode: "other" },
        { amount: 9999, paidOn: "2026-12-10", categoryCode: "salaries" },
      ],
    });
    expect(result.month).toEqual({ in: 98650, out: 14740, left: 83910 });
    expect(result.day).toEqual({ in: 650, out: 0, left: 650 });
  });
});

describe("profs, bénéfice et propriétaire", () => {
  it("reprend l'exemple : 100 000 − 40 000 − 15 000 − 10 000", () => {
    const result = computeSimpleOverview({
      ...base,
      entries: [{ amount: 100000, paidOn: "2026-12-05" }],
      expenses: [{ amount: 10000, paidOn: "2026-12-06", categoryCode: "rent" }],
      teachers: [
        prof({ id: "owner", name: "Elboukhari", salary: 15000, revenue: 30000 }),
        prof({ id: "a", salary: 25000, paidOut: 25000, revenue: 50000 }),
        prof({ id: "b", salary: 15000, paidOut: 5000, revenue: 20000 }),
      ],
    });
    expect(result.net).toEqual({ income: 100000, salaries: 55000, charges: 10000, profit: 35000 });
    expect(result.owner).toEqual({ found: true, salary: 15000, center: 35000, total: 50000, salaryMissing: false });
    expect(result.totals).toEqual({ revenue: 100000, salary: 55000, paid: 30000, remaining: 25000, overpaid: 0, centerShare: 45000 });
    expect(result.teachers[0].id).toBe("owner");
  });

  it("ne déduit jamais deux fois un salaire déjà versé, même trop versé", () => {
    const result = computeSimpleOverview({
      ...base,
      entries: [{ amount: 20000, paidOn: "2026-12-05" }],
      teachers: [prof({ id: "m", students: 60, paidStudents: 58, revenue: 18000, salary: 12000, paidOut: 21800 })],
    });
    const [teacher] = result.teachers;
    expect(teacher).toMatchObject({ remaining: 0, cost: 12000, overpaid: 9800, centerShare: 6000, unpaidStudents: 2, percent: 67 });
    expect(result.net.salaries).toBe(12000);
    expect(result.totals.overpaid).toBe(9800);
    expect(result.net.profit).toBe(8000);
  });

  it("signale un salaire de propriétaire non défini au lieu d'inventer un montant", () => {
    const result = computeSimpleOverview({ ...base, teachers: [prof({ id: "owner", rates: [0], revenue: 5000 })] });
    expect(result.owner).toMatchObject({ found: true, salary: 0, salaryMissing: true });
    expect(result.teachers[0].percent).toBeNull();
  });

  it("cache un prof sans élèves, sans argent et sans versement", () => {
    const result = computeSimpleOverview({ ...base, teachers: [prof({ id: "vide" }), prof({ id: "x", paidOut: 100 })] });
    expect(result.teachers.map((teacher) => teacher.id)).toEqual(["x"]);
  });

  it("compte les salaires saisis en charge qu'on n'a pas su relier à un prof", () => {
    const result = computeSimpleOverview({ ...base, entries: [{ amount: 1000, paidOn: "2026-12-02" }], unassignedSalaries: 300 });
    expect(result.net).toEqual({ income: 1000, salaries: 300, charges: 0, profit: 700 });
  });
});

describe("répartition des paiements entre profs", () => {
  it("partage sans perdre de dirham", () => {
    expect(splitAmount(1000, [300, 250, 200, 150, 150])).toEqual([286, 238, 190, 143, 143]);
    expect(splitAmount(500, [250, 250])).toEqual([250, 250]);
    expect(splitAmount(101, [0, 0])).toEqual([51, 50]);
  });

  it("un pack est partagé selon le prix de chaque matière, jamais compté deux fois", () => {
    const singlePrice = new Map([["1BAC:MATH", 250], ["1BAC:FR", 300], ["2BAC:SVT", 250]]);
    const teachers: Record<string, string> = { MATH: "lamine", FR: "mohcine", SVT: "owner" };
    const { byTeacher, unattributed } = attributeRevenue({
      payments: [
        { amount: 550, studentId: "s1", levelCode: "1BAC", subjects: ["MATH", "FR"], periodMonth: "2026-12-01" },
        { amount: 250, studentId: "s2", levelCode: "2BAC", subjects: ["SVT"], periodMonth: "2026-12-01" },
        { amount: 100, studentId: "s3", levelCode: "2BAC", subjects: ["SVT"], periodMonth: "2026-12-01" },
      ],
      singlePrice,
      teacherFor: (student, subject) => (student === "s3" ? null : teachers[subject]),
    });
    expect(Object.fromEntries(byTeacher)).toEqual({ lamine: 250, mohcine: 300, owner: 250 });
    expect(unattributed).toBe(100);
  });
});

it("écrit le nombre d'élèves correctement", () => {
  expect([0, 1, 2, 10, 11, 78].map(studentsInDarija)).toEqual([
    "حتى تلميذ", "تلميذ واحد", "جوج تلامذ", "10 تلامذ", "11 تلميذ", "78 تلميذ",
  ]);
});

it("garde 100 % des cours du propriétaire sans ajouter une deuxième fois sa rémunération", () => {
  const view = computeSimpleOverview({
    ...base, entries: [{ amount: 1500, paidOn: base.day }],
    teachers: [prof({ id: "owner", revenue: 1000, salary: 400 }), prof({ revenue: 500, salary: 300 })],
    expenses: [{ amount: 100, paidOn: base.day, categoryCode: "other" }],
  });
  expect(view.teachers.map(gainForOwner)).toEqual([1000, 200]);
  expect(combinedGain(view.teachers)).toBe(1200);
  expect(view.net.profit).toBe(700);
  expect(view.owner.total).toBe(1100);
});

it("regroupe les règlements actifs à la date admin, sans salaire ni report au lendemain", () => {
  const row = { label: "Eau", due_date: "2026-12-22", category: null,
    payments: [{ amount_dh: 200, voided_at: null }, { amount_dh: 50, voided_at: null }, { amount_dh: 90, voided_at: "annulé" }] };
  const expenses = overviewCharges([row, { ...row, category: { code: "salaries" } }]);
  expect(expenses.length).toBe(1);
  expect(computeSimpleOverview({ ...base, expenses }).day.out).toBe(0);
  expect(computeSimpleOverview({ ...base, expenses, day: row.due_date }).day.out).toBe(250);
  expect(computeSimpleOverview({ ...base, expenses }).month.out).toBe(250);
});

describe("charges jour par jour", () => {
  const row = (label: string, amount: number, due_date: string, voided_at: string | null = null, code = "other") =>
    ({ label, due_date, category: { code }, payments: [{ amount_dh: amount, voided_at }] });
  const days = (rows: ReturnType<typeof row>[], today = "2026-12-23") => chargesByDay(overviewCharges(rows), "2026-12-01", today);

  it("range chaque charge de l'admin dans son jour, le plus récent d'abord", () => {
    expect(days([row("Eau", 100, "2026-12-22"), row("Ménage", 250, "2026-12-23"), row("Papier", 50, "2026-12-22")])).toEqual([
      { date: "2026-12-23", total: 250, charges: [{ label: "Ménage", amount: 250 }] },
      { date: "2026-12-22", total: 150, charges: [{ label: "Eau", amount: 100 }, { label: "Papier", amount: 50 }] },
    ]);
  });

  it("après minuit, la charge du 23 passe à hier et aujourd'hui repart à zéro", () => {
    expect(days([row("Ménage", 250, "2026-12-23")], "2026-12-24")).toEqual([
      { date: "2026-12-24", total: 0, charges: [] },
      { date: "2026-12-23", total: 250, charges: [{ label: "Ménage", amount: 250 }] },
    ]);
  });

  it("le total des jours égale la carte du mois, sans salaires, annulations ni autre mois", () => {
    const rows = [row("Eau", 100, "2026-12-02"), row("Net", 40, "2026-12-23"), row("Prof", 900, "2026-12-05", null, "salaries"),
      row("Erreur", 70, "2026-12-06", "2026-12-07"), row("Novembre", 60, "2026-11-30")];
    const month = computeSimpleOverview({ ...base, expenses: overviewCharges(rows) }).month.out;
    expect(days(rows).reduce((sum, day) => sum + day.total, 0)).toBe(month);
    expect(month).toBe(140);
  });
});
