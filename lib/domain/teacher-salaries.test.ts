import { describe, expect, it } from "vitest";
import { matchTeacher, salariesByTeacher, type SalaryTeacher } from "@/lib/domain/teacher-salaries";

const teacher = (id: string, name: string, groups: [string, string][] = [], active = true): SalaryTeacher => ({
  id,
  name,
  active,
  groups: groups.map(([level, subject]) => ({ level, subject })),
});
const teachers = [
  teacher("old", "Hicham Ouazzani", [], false),
  teacher("ayoub", "Ayoub ", [["2BAC", "Physique-Chimie"]]),
  teacher("mohcine", "Mohcine ", [["1BAC", "Français"]]),
  teacher("raziki", "Raziki ", [["1BAC", "Physique-Chimie"], ["3AC", "Physique-Chimie"]]),
  teacher("hicham", "Hicham ", [["3AC", "Mathématiques"]]),
  teacher("amine-fr", "AMINE BALBZIOUI ", [["3AC", "Français"]]),
  teacher("amine-maths", "PROF AMINE LMSAOUEB ", [["2BAC", "Mathématiques"]]),
];

describe("matchTeacher", () => {
  it.each([
    ["khlas amine 2bac maths", "amine-maths"],
    ["Prof amine 2bac", "amine-maths"],
    ["khlas mohssine 1bac fr", "mohcine"],
    ["Prof raziki 3ac / 1bac", "raziki"],
    ["Hichame 3ac", "hicham"],
  ])("%s → %s", (label, id) => {
    expect(matchTeacher(label, teachers)).toBe(id);
  });

  it("n'attribue rien en cas de doute", () => {
    expect(matchTeacher("Prof amine", teachers)).toBeNull();
    expect(matchTeacher("salaire inconnu", teachers)).toBeNull();
  });
});

describe("salariesByTeacher", () => {
  it("additionne versements et charges, sans perdre un dirham", () => {
    const { rows, unassigned } = salariesByTeacher(
      teachers,
      [{ teacherId: "mohcine", amount: 9800 }, { teacherId: "mohcine", amount: 12000 }, { teacherId: "ayoub", amount: 9300 }],
      [
        { label: "khlas amine 2bac maths", amount: 14100 },
        { label: "khlas mohssine 1bac fr", amount: 13600 },
        { label: "Prof raziki 3ac / 1bac", amount: 2650 },
        { label: "Hichame 3ac", amount: 1150 },
        { label: "Prof amine 2bac", amount: 1000 },
        { label: "Prof amine", amount: 70 },
      ],
    );
    expect(rows.map((row) => [row.id, row.amount])).toEqual([
      ["mohcine", 35400],
      ["amine-maths", 15100],
      ["ayoub", 9300],
      ["raziki", 2650],
      ["hicham", 1150],
      ["amine-fr", 0],
    ]);
    expect(unassigned).toBe(70);
    expect(rows.reduce((sum, row) => sum + row.amount, unassigned)).toBe(63670);
  });
});
