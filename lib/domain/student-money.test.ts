import { expect, it } from "vitest";
import type { ShareLine } from "./billing";
import { hasTeacher, isShared, moneyStory, slice, storyText, studentMoney } from "./student-money";
import { studentsInDarija } from "./simple-overview";

const month = "2026-12-01";
const rate: Record<string, [string | null, number]> = { FR: ["mohcine", 200], HG: ["raziki", 100], MATH: ["lamine", 150], SVT: ["owner", 150], PC: [null, 0] };
const take = (studentId: string, codes: string[], paid = true) => codes.map((code): ShareLine => ({
  teacherId: rate[code][0], teacherName: "", studentId, studentName: studentId, studentPaid: paid, groupId: null, groupName: null, subjectCode: code, subjectName: code,
  levelCode: "1BAC", planName: "", calculated: rate[code][1], payable: paid ? rate[code][1] : 0, amountDue: 1, amountPaid: 1, missingRule: false, unassigned: !rate[code][0],
}));
const pay = (studentId: string, amount: number, subjects: string[], periodMonth = month) => ({ studentId, name: studentId, amount, subjects, periodMonth, levelCode: "1BAC" });
const names = new Map([["mohcine", "محسن"], ["raziki", "رازيقي"], ["lamine", "لامين"], ["owner", "البوخاري"]]);

const lines = [
  ...take("walid", ["FR"]), ...take("remise", ["FR"]), ...take("pack", ["FR", "HG", "MATH"]), ...take("avance", ["FR"]),
  ...take("moitie", ["FR", "MATH"], false), ...take("rien", ["FR"], false), ...take("svt", ["SVT"]), ...take("svtfr", ["SVT", "FR"]), ...take("vide", ["FR", "PC"]),
];
const payments = [
  pay("walid", 300, ["FR"]), pay("remise", 250, ["FR"]), pay("pack", 400, ["FR", "HG", "MATH"]), pay("pack", 300, ["FR", "HG", "MATH"]), pay("moitie", 100, ["FR", "MATH"]),
  pay("svt", 250, ["SVT"]), pay("svtfr", 500, ["SVT", "FR"]), pay("vide", 500, ["FR", "PC"]), pay("walid", 300, ["FR"], "2026-11-01"), pay("parti", 90, ["FR"]),
];
const rows = studentMoney({ month, lines, payments, teacherFor: (_, subject) => rate[subject][0] });

it("un pack n'est jamais divisé : 700 − (200 + 100 + 150) = 250", () => {
  const pack = rows.find((row) => row.studentId === "pack")!;
  expect(isShared(pack)).toBe(true);
  expect(slice([pack], "owner")).toEqual({ students: 1, paid: 700, teachers: 450, gain: 250 });
  expect(moneyStory([pack], { ownerId: "owner", names })).toEqual([{
    label: "باك ديال 3 مواد", students: 1, gain: 250,
    lines: [{ students: 1, paid: 700, gain: 250, note: null, shares: [{ name: "محسن", amount: 200 }, { name: "لامين", amount: 150 }, { name: "رازيقي", amount: 100 }] }],
  }]);
});

it("chaque dirham est compté une seule fois", () => {
  const known = rows.filter((row) => row.shares.length > 0);
  const packs = slice(known.filter(isShared), "owner");
  const alone = [...names.keys()].map((id) => slice(known.filter((row) => !isShared(row) && hasTeacher(row, id)), "owner"));
  const lost = rows.filter((row) => row.shares.length === 0).reduce((sum, row) => sum + row.paid, 0);
  expect(lost).toBe(90);
  expect(packs.paid + alone.reduce((sum, item) => sum + item.paid, 0) + lost).toBe(payments.reduce((sum, item) => sum + item.amount, 0));
  const salaries = lines.filter((line) => line.teacherId && line.teacherId !== "owner").reduce((sum, line) => sum + line.payable, 0);
  expect(packs.teachers + alone.reduce((sum, item) => sum + item.teachers, 0)).toBe(salaries);
});

it("range les élèves : seul, réduction, payé avant, autre mois, pas fini", () => {
  expect(Object.fromEntries(rows.map((row) => [`${row.studentId}:${row.status}`, row.paid]))).toMatchObject({
    "walid:paid": 300, "walid:other": 300, "avance:early": 0, "moitie:partial": 100, "rien:unpaid": 0, "pack:paid": 700,
  });
  const mine = rows.filter((row) => !isShared(row) && hasTeacher(row, "mohcine"));
  const [part] = moneyStory(mine, { ownerId: "owner", names, singlePrice: new Map([["1BAC:FR", 300]]) });
  expect(part.lines.map((line) => [line.paid, line.gain, line.note])).toEqual([
    [300, 100, null], [300, 300, "خلاص ديال شهر آخر"], [250, 50, "ريدكسيون: الثمن العادي 300 درهم"], [0, -200, "خلصو قبل هاد الشهر، والأستاذ كياخد حقو دابا"],
  ]);
  expect(part.gain).toBe(slice(mine, "owner").gain);
});

it("les cours du propriétaire restent entiers chez lui", () => {
  expect(slice(rows.filter((row) => row.studentId === "svt"), "owner").gain).toBe(250);
  expect(slice(rows.filter((row) => row.studentId === "svtfr"), "owner")).toMatchObject({ paid: 500, teachers: 200, gain: 300 });
});

it("écrit le même calcul en texte", () => {
  const parts = moneyStory(rows.filter((row) => row.studentId === "pack"), { ownerId: "owner", names });
  expect(storyText("الباكات", [{ heading: "الباك", parts, total: "المجموع" }], studentsInDarija)).toContain("تلميذ واحد: 700 − (محسن 200 + لامين 150 + رازيقي 100) = 250 درهم");
});
