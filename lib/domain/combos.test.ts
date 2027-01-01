import { expect, it } from "vitest";
import { missingCombos } from "./combos";

const one = (code: string, price = 150) => ({ id: code, name: code, kind: "subject" as const, price_dh: price, active: true, subjects: [{ id: code, code }] });
const pack = (codes: string, active = true) => ({ id: codes, name: codes, kind: "pack" as const, price_dh: 300, active, subjects: codes.split("+").map((code) => ({ id: code, code })) });
const college = [one("MATH"), one("SVT"), one("FR"), one("PC"), pack("MATH+FR"), pack("PC+SVT"), pack("SVT+MATH"), pack("MATH+PC+FR+SVT")];

it("troisième année collège : les trois paires et les quatre trios qui manquent", () => {
  expect(missingCombos(college).map(({ name, sum }) => `${name} ${sum}`)).toEqual([
    "MATH + PC 300", "PC + FR 300", "FR + SVT 300", "MATH + PC + FR 450", "MATH + PC + SVT 450", "MATH + FR + SVT 450", "PC + FR + SVT 450",
  ]);
});

it("rien en double, rien de ce que l'administrateur a arrêté, rien au-delà de quatre matières", () => {
  expect(missingCombos([one("MATH", 250), one("PC", 200), pack("PC+MATH", false)])).toEqual([]);
  expect(missingCombos([one("MATH", 250), one("PC", 200)])).toMatchObject([{ name: "MATH + PC", sum: 450 }]);
  expect(missingCombos(["MATH", "PC", "FR", "HG", "EI"].map((code) => one(code)))).toEqual([]);
  expect(missingCombos([one("MATH")])).toEqual([]);
});
