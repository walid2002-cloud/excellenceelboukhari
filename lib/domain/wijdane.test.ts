import { expect, it } from "vitest";
import { parseWijdane } from "./wijdane";

const pasted = "راني ساليت، 79 تلميذ.\nالورقة 1، المجموعة الكبيرة (3 تلاميذ)\n\n1. أمل تجربة\n2. سعد مثال (؟)\n10. نور عينة\nالورقة 2، المجموعة الصغيرة\n\n1. هند تجربة\n\nقول ليا دابا شنو هي المشكلة.";

it("lit la liste collée : seulement les noms, les deux feuilles ensemble", () => {
  expect(parseWijdane(pasted)).toEqual([
    { name: "أمل تجربة", check: false }, { name: "سعد مثال", check: true }, { name: "نور عينة", check: false }, { name: "هند تجربة", check: false },
  ]);
});

it("rend une liste vide sans nom", () => {
  expect(parseWijdane(" \n ")).toEqual([]);
});
