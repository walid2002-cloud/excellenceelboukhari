import { describe, expect, it } from "vitest";
import { matchesStudentCode, parseStudentCodeQuery, studentCode } from "./format";

const ID = "c1000000-0000-4000-8000-000000000001";
const ID_HEX = "7161d0a7-0a1e-4633-a391-2bc2894dac3f";

describe("identifiant élève", () => {
  it("préfixe selon le niveau", () => {
    expect(studentCode(ID, "3AC")).toBe("C-0001");
    expect(studentCode(ID, "TCS")).toBe("TC-0001");
    expect(studentCode(ID, "2BAC")).toBe("2BAC-0001");
    expect(studentCode(ID)).toBe("EL-0001");
  });

  it("reconnaît une recherche d'identifiant, pas un nom", () => {
    expect(parseStudentCodeQuery("c001")).toEqual({ prefix: "c", suffix: "001" });
    expect(parseStudentCodeQuery("C-0001")).toEqual({ prefix: "c", suffix: "0001" });
    expect(parseStudentCodeQuery("2bac 12")).toEqual({ prefix: "2bac", suffix: "12" });
    expect(parseStudentCodeQuery("c")).toBeNull();
    expect(parseStudentCodeQuery("chdyaf")).toBeNull();
  });

  it("« c001 » trouve C-0001 mais pas un autre niveau ni un autre numéro", () => {
    expect(matchesStudentCode(ID, "3AC", "c001")).toBe(true);
    expect(matchesStudentCode(ID, "3AC", "C-0001")).toBe(true);
    expect(matchesStudentCode(ID, "3AC", "1")).toBe(true);
    expect(matchesStudentCode(ID, "2BAC", "c001")).toBe(false);
    expect(matchesStudentCode(ID, "3AC", "c002")).toBe(false);
    expect(matchesStudentCode(ID_HEX, "3AC", "c-ac3f")).toBe(true);
  });
});
