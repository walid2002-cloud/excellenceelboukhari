import { expect, it } from "vitest";
import { centreStats, withoutPack, encodeAbsence, encodePaid, encodePrices, isDay, isMonth, isSingle, monthMoney, moveDay, moveMonth, readList, readPrices, toMonth } from "./centre-month";
import { recordFile, toStudents } from "./centres";

const T = 1767000000000;
const paid = (at: number, id: string, pack: boolean, amount: number) => recordFile(T + at, id, "m", encodePaid({ pack, amount }));

it("garde le dernier paiement de chaque élève", () => {
  const files = [paid(1, "student01", true, 125), paid(3, "student01", false, 140), paid(1, "student02", true, 125), recordFile(T + 2, "student02", "m", encodePaid(null)), paid(1, "student03", true, 125)];
  const month = toMonth(files.reverse());
  expect(month.paid.map(({ id, pack }) => [id, pack]).sort()).toEqual([["student01", false], ["student03", true]]);
  expect(monthMoney(month, { pack: 0, solo: 0 })).toEqual({ total: 265, pack: 1, solo: 1 });
  expect(toStudents(files)).toEqual([]);
});

it("prend le prix du centre si le paiement a été noté avant", () => {
  expect(monthMoney(toMonth([paid(1, "student01", true, 0), paid(1, "student02", false, 140)]), { pack: 200, solo: 300 }).total).toBe(340);
});

it("compte les absences jour par jour", () => {
  const absence = (at: number, day: string, yes: boolean) => recordFile(T + at, "student01", "a", encodeAbsence(day, yes));
  expect(toMonth([absence(1, "2026-12-30", true), absence(2, "2026-12-04", true), absence(3, "2026-12-11", true), absence(4, "2026-12-11", false)]).absences).toEqual([{ id: "student01", days: [4, 30] }]);
});

it("n'accepte que de vrais mois et de vrais jours", () => {
  const today = "2026-12-30";
  expect(["2026-12", "2027-01", "2027-02", "2026-13", "x", undefined].map((month) => isMonth(month, today))).toEqual([true, true, false, false, false, false]);
  expect(["2026-12-30", "2026-12-31", "2026-02-30", "2026-1-1", null].map((day) => isDay(day, today))).toEqual([true, false, false, false, false]);
  expect([moveMonth("2026-12", 1), moveMonth("2027-01", -1), moveDay("2027-01-01", -1)]).toEqual(["2027-01", "2026-12", "2026-12-31"]);
  expect([readPrices(encodePrices({ pack: 125, solo: 140 })), readPrices("x"), readPrices()]).toEqual([{ pack: 125, solo: 140 }, null, null]);
});

it("lit une liste donnée dans un lien, et un centre à prix unique", () => {
  const code = Buffer.from(JSON.stringify({ n: "Centre Test", o: "svt", m: "2026-12", p: 110, l: ["Élève Un", "تلميذ جوج"] })).toString("base64url");
  expect(readList(code)).toEqual({ name: "Centre Test", names: ["Élève Un", "تلميذ جوج"], option: "svt", month: "2026-12", price: 110 });
  expect([readList("x"), readList(""), readList(Buffer.from("{}").toString("base64url"))]).toEqual([null, null, null]);
  expect([{ pack: 0, solo: 110 }, { pack: 125, solo: 140 }, { pack: 0, solo: 0 }].map(isSingle)).toEqual([true, false, false]);
});

it("chiffres d'un centre : payés de la liste, argent de tous, prix manquant signalé", () => {
  const month = toMonth([paid(1, "student01", false, 110), paid(1, "student02", false, 0), paid(1, "retire001", false, 110)]);
  expect(centreStats(["student01", "student02", "student03"], month, { pack: 0, solo: 100 })).toEqual({ students: 3, paid: 2, unpaid: 1, money: 320, noPrice: false });
  expect(centreStats(["student01", "student02"], month, { pack: 0, solo: 0 })).toMatchObject({ money: 220, noPrice: true });
});

it("PACK n'existe pas à Errahma et Sidi Moumen", () => {
  expect(["ERRAHMA-CENTRE OUMAIMA", "SIDI MOUMEN-CENTRE GSM", "الرحمة", "سيدي مومن"].every(withoutPack)).toBe(true);
  expect(["وجدان أكاديمي", "MOHAMMEDIA -EXO AYOUB", "Abderrahmane"].some(withoutPack)).toBe(false);
  expect(isSingle({ pack: 0, solo: 0, single: true })).toBe(true);
});
