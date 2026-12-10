import { describe, expect, it } from "vitest";
import {
  matchesTeacherQuery,
  phoneToTelHref,
  validateMoroccanPhone,
  validateTeacherName,
} from "./teachers";

describe("teachers domain helpers", () => {
  it("accepts accented, hyphenated, apostrophe, and Arabic names", () => {
    expect(validateTeacherName("El-Malki", "Chloé").ok).toBe(true);
    expect(validateTeacherName("O'Connor", "Jean-Luc").ok).toBe(true);
    expect(validateTeacherName("بنعلي", "محمد").ok).toBe(true);
    expect(validateTeacherName("A", "").ok).toBe(false);
    expect(validateTeacherName("Bad123", "").ok).toBe(false);
  });

  it("validates optional Moroccan phone numbers (06, 07, +212)", () => {
    expect(validateMoroccanPhone("")).toEqual({ ok: true, formatted: null, telHref: null });
    expect(validateMoroccanPhone("0612345678")).toEqual({
      ok: true,
      formatted: "06 12 34 56 78",
      telHref: "tel:+212612345678",
    });
    expect(validateMoroccanPhone("+212 7 98 76 54 32")).toEqual({
      ok: true,
      formatted: "+212 7 98 76 54 32",
      telHref: "tel:+212798765432",
    });
    expect(validateMoroccanPhone("0512345678").ok).toBe(false);
    expect(validateMoroccanPhone("12345").ok).toBe(false);
  });

  it("matches teacher search by name or phone in 06 or +212 format", () => {
    const t = { full_name: "Élodie Ben-Ali", phone: "06 12 34 56 78" };
    expect(matchesTeacherQuery(t, "elodie")).toBe(true);
    expect(matchesTeacherQuery(t, "061234")).toBe(true);
    expect(matchesTeacherQuery(t, "+21261234")).toBe(true);
    expect(phoneToTelHref(t.phone)).toBe("tel:+212612345678");
  });
});
