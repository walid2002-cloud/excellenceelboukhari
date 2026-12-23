import { describe, expect, it } from "vitest";
import { dirhamsInDarija, numberToDarija } from "./darija-numbers";

describe("chiffres en darija", () => {
  it("dit les petits nombres", () => {
    expect([0, 2, 9, 11, 15, 19, 20, 21, 99].map(numberToDarija)).toEqual([
      "صفر", "جوج", "تسعة", "حضاش", "خمسطاش", "تسعطاش", "عشرين", "واحد وعشرين", "تسعة وتسعين",
    ]);
  });

  it("dit les centaines et les milliers", () => {
    expect(numberToDarija(250)).toBe("ميتين وخمسين");
    expect(numberToDarija(3000)).toBe("تلت آلاف");
    expect(numberToDarija(14740)).toBe("ربعطاش ألف وسبع مية وربعين");
    expect(numberToDarija(98650)).toBe("تمنية وتسعين ألف وست مية وخمسين");
    expect(numberToDarija(1_200_000)).toBe("مليون وميتين ألف");
  });

  it("accorde le mot درهم comme les exemples demandés", () => {
    expect(dirhamsInDarija(29002)).toBe("تسعة وعشرين ألف وجوج دراهم");
    expect(dirhamsInDarija(15000)).toBe("خمسطاش ألف درهم");
    expect(dirhamsInDarija(35000)).toBe("خمسة وتلاتين ألف درهم");
    expect(dirhamsInDarija(50000)).toBe("خمسين ألف درهم");
    expect(dirhamsInDarija(1)).toBe("درهم واحد");
    expect(dirhamsInDarija(7)).toBe("سبعة دراهم");
    expect(dirhamsInDarija(-250)).toBe("ناقص ميتين وخمسين درهم");
  });
});
