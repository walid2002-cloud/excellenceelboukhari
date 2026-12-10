import { describe, expect, it } from "vitest";
import { resolveSubjectPricing, type PricingPlan } from "./pricing";

const plans3ac: PricingPlan[] = [
  { id: "p-math", name: "MATH", kind: "subject", price: 150, subjects: [{ id: "math", code: "MATH", name: "Mathématiques" }] },
  { id: "p-pc", name: "PC", kind: "subject", price: 150, subjects: [{ id: "pc", code: "PC", name: "Physique-Chimie" }] },
  { id: "p-svt", name: "SVT", kind: "subject", price: 150, subjects: [{ id: "svt", code: "SVT", name: "SVT" }] },
  { id: "p-fr", name: "FR", kind: "subject", price: 150, subjects: [{ id: "fr", code: "FR", name: "Français" }] },
  {
    id: "p-pc-svt",
    name: "PC + SVT",
    kind: "pack",
    price: 300,
    subjects: [
      { id: "pc", code: "PC", name: "Physique-Chimie" },
      { id: "svt", code: "SVT", name: "SVT" },
    ],
  },
  {
    id: "p-pack4",
    name: "PACK 4M",
    kind: "pack",
    price: 500,
    subjects: [
      { id: "math", code: "MATH", name: "Mathématiques" },
      { id: "pc", code: "PC", name: "Physique-Chimie" },
      { id: "svt", code: "SVT", name: "SVT" },
      { id: "fr", code: "FR", name: "Français" },
    ],
  },
];

describe("resolveSubjectPricing", () => {
  it("resolves 2-subject bundle without pack discount to individual prices", () => {
    const r = resolveSubjectPricing({ levelPlans: plans3ac, subjectIds: ["pc", "svt"] });
    expect(r?.planIds).toEqual(["p-pc-svt"]);
    expect(r?.isPack).toBe(false);
    expect(r?.monthlyTotal).toBe(300);
    expect(r?.perSubjectPrice.pc).toEqual({ price: 150, includedInPack: false });
  });

  it("resolves 3 subjects to individual plans when no 3-subject pack exists", () => {
    const r = resolveSubjectPricing({ levelPlans: plans3ac, subjectIds: ["pc", "svt", "math"] });
    expect(r?.planIds).toHaveLength(3);
    expect(r?.isPack).toBe(false);
    expect(r?.monthlyTotal).toBe(450);
  });

  it("upgrades automatically to PACK 4M when all 4 subjects are selected", () => {
    const r = resolveSubjectPricing({ levelPlans: plans3ac, subjectIds: ["pc", "svt", "math", "fr"], reductionDh: 50 });
    expect(r?.planIds).toEqual(["p-pack4"]);
    expect(r?.isPack).toBe(true);
    expect(r?.packName).toBe("PACK 4M");
    expect(r?.catalogPrice).toBe(500);
    expect(r?.reductionDh).toBe(50);
    expect(r?.monthlyTotal).toBe(450);
    expect(r?.perSubjectPrice.math).toEqual({ price: null, includedInPack: true });
  });
});
