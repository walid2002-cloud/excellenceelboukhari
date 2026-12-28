import { expect, it } from "vitest";
import { parseWijdane, writeWijdane } from "./wijdane";

const pasted = "راني ساليت، 79 تلميذ.\nالورقة 1، المجموعة الكبيرة (3 تلاميذ)\n\n1. أمل تجربة\n2. سعد مثال (؟)\n10. نور عينة\nالورقة 2، المجموعة الصغيرة\n\n1. هند تجربة\n\nقول ليا دابا شنو هي المشكلة.";

it("lit la liste collée : seulement les noms, un groupe par feuille", () => {
  expect(parseWijdane(pasted)).toEqual([
    [{ name: "أمل تجربة", check: false }, { name: "سعد مثال", check: true }, { name: "نور عينة", check: false }],
    [{ name: "هند تجربة", check: false }],
  ]);
});

it("garde tout après une modification, même un nom ajouté avec un numéro", () => {
  const groups = parseWijdane(pasted);
  expect(parseWijdane(writeWijdane(groups))).toEqual(groups);
  expect(parseWijdane(`${writeWijdane(groups)}\n5. ليلى جديدة`).map((group) => group.length)).toEqual([3, 2]);
});

it("rend une liste vide sans nom", () => {
  expect(parseWijdane(" \n ")).toEqual([]);
});
