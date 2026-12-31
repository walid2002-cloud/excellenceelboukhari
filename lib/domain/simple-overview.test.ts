import { describe, expect, it } from "vitest";
import { combinedGain, gainForOwner, monthAfterSalaries, ownerPocket, paymentsOfDay, overviewCharges, attributeRevenue, computeSimpleOverview, splitAmount, studentsInDarija, type TeacherInput } from "./simple-overview";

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

describe("bloc du mois : charges et salaires des profs, sauf El Boukhari", () => {
  const overview = computeSimpleOverview({
    ...base,
    entries: [{ amount: 10000, paidOn: "2026-12-05" }],
    expenses: [
      { amount: 1500, paidOn: "2026-12-06", categoryCode: "other" },
      { amount: 700, paidOn: "2026-12-07", categoryCode: "salaries" },
    ],
    teachers: [
      prof({ id: "owner", students: 5, salary: 2000 }),
      prof({ id: "a", students: 4, salary: 1200, paidOut: 700 }),
      prof({ id: "b", students: 3, salary: 800 }),
    ],
  });

  it("compte chaque salaire une seule fois et laisse de côté celui du propriétaire", () => {
    expect(monthAfterSalaries(overview)).toEqual({ in: 10000, charges: 1500, salaries: 2000, left: 6500 });
  });

  it("le reste du mois est égal au total du propriétaire", () => {
    expect(monthAfterSalaries(overview).left).toBe(overview.owner.total);
  });

  it("autres profs + sa matière − charges + reste = son total", () => {
    const pocket = ownerPocket(overview);
    expect(pocket.fromTeachers + pocket.subject - pocket.charges + pocket.other).toBe(overview.owner.total);
  });
});

describe("carte du jour : entré, sorti, reste", () => {
  const card = (entries: { amount: number; paidOn: string }[], charges: { amount: number; paidOn: string; categoryCode?: string }[], day = "2026-12-24") =>
    computeSimpleOverview({ ...base, day, monthTo: day, entries, expenses: charges.map((row) => ({ categoryCode: "other", ...row })) }).day;

  it("aucun mouvement : 0, 0, 0", () => {
    expect(card([], [])).toEqual({ in: 0, out: 0, left: 0 });
  });

  it("entrées 0 et dépenses 250 : -250", () => {
    expect(card([], [{ amount: 250, paidOn: "2026-12-24" }])).toEqual({ in: 0, out: 250, left: -250 });
  });

  it("entrées 1 000 et dépenses 250 : 750", () => {
    expect(card([{ amount: 1000, paidOn: "2026-12-24" }], [{ amount: 250, paidOn: "2026-12-24" }])).toEqual({ in: 1000, out: 250, left: 750 });
  });

  it("un salaire de prof saisi dans les charges n'est pas une dépense du jour", () => {
    expect(card([], [{ amount: 900, paidOn: "2026-12-24", categoryCode: "salaries" }]).out).toBe(0);
  });

  it("paiements juste avant et juste après minuit : chacun dans sa journée", async () => {
    const { todayInCasablanca } = await import("@/lib/dates");
    const entries = [
      { amount: 300, paidOn: todayInCasablanca(new Date("2026-12-23T23:59:59Z")) },
      { amount: 500, paidOn: todayInCasablanca(new Date("2026-12-24T00:00:00Z")) },
    ];
    expect(card(entries, [], "2026-12-23").in).toBe(300);
    expect(card(entries, [], "2026-12-24").in).toBe(500);
  });

  it("le détail a une ligne par élève et sa somme est le total entré", () => {
    const rows = [
      { studentId: "b", name: "Sara", level: "2BAC", amount: 250, paidOn: "2026-12-24" },
      { studentId: "a", name: "Adam", level: "3AC", amount: 150, paidOn: "2026-12-24" },
      { studentId: "b", name: "Sara", level: "2BAC", amount: 100, paidOn: "2026-12-24" },
      { studentId: "a", name: "Adam", level: "3AC", amount: 999, paidOn: "2026-12-23" },
    ];
    const lines = paymentsOfDay(rows, "2026-12-24");
    expect(lines).toEqual([{ name: "Adam", level: "3AC", amount: 150 }, { name: "Sara", level: "2BAC", amount: 350 }]);
    expect(lines.reduce((sum, line) => sum + line.amount, 0)).toBe(card(rows, []).in);
  });
});
