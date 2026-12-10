export type PricingPlan = {
  id: string;
  name: string;
  kind: "subject" | "pack";
  price: number;
  subjects: { id: string; code: string; name: string }[];
};

export type ResolvedSubjectPricing = {
  planIds: string[];
  planLabel: string;
  isPack: boolean;
  packName: string | null;
  catalogPrice: number;
  reductionDh: number;
  monthlyTotal: number;
  subjectIds: string[];
  perSubjectPrice: Record<string, { price: number | null; includedInPack: boolean }>;
};

function setKey(ids: string[]): string {
  return [...new Set(ids)].sort().join("|");
}

/**
 * Resolves a set of subject IDs for a level into the configured plan(s),
 * applying pack rules and preserving/clamping any student reduction.
 */
export function resolveSubjectPricing(input: {
  levelPlans: PricingPlan[];
  subjectIds: string[];
  reductionDh?: number;
}): ResolvedSubjectPricing | null {
  const uniqueIds = [...new Set(input.subjectIds.filter(Boolean))];
  if (uniqueIds.length === 0) return null;

  const targetKey = setKey(uniqueIds);
  const singleBySubject = new Map<string, PricingPlan>();
  for (const plan of input.levelPlans) {
    if (plan.kind === "subject" && plan.subjects.length === 1) {
      singleBySubject.set(plan.subjects[0].id, plan);
    }
  }

  // 1. Check for an exact pack plan matching the exact set of subjects
  const matchingPack = input.levelPlans.find(
    (plan) => plan.kind === "pack" && setKey(plan.subjects.map((s) => s.id)) === targetKey,
  );

  let planIds: string[] = [];
  let planLabel = "";
  let catalogPrice = 0;
  let isPack = false;
  let packName: string | null = null;
  const perSubjectPrice: Record<string, { price: number | null; includedInPack: boolean }> = {};

  if (matchingPack) {
    planIds = [matchingPack.id];
    planLabel = matchingPack.name;
    catalogPrice = matchingPack.price;
    const sumSingles = uniqueIds.reduce((sum, id) => sum + (singleBySubject.get(id)?.price ?? 0), 0);
    isPack =
      /^pack\b/i.test(matchingPack.name.trim()) ||
      (sumSingles > 0 && matchingPack.price < sumSingles);
    packName = isPack ? matchingPack.name : null;
    for (const id of uniqueIds) {
      perSubjectPrice[id] = {
        price: isPack ? null : (singleBySubject.get(id)?.price ?? null),
        includedInPack: isPack,
      };
    }
  } else {
    // 2. Fall back to individual subject plans
    const matchedSingles: PricingPlan[] = [];
    for (const id of uniqueIds) {
      const single = singleBySubject.get(id);
      if (!single) return null;
      matchedSingles.push(single);
      perSubjectPrice[id] = { price: single.price, includedInPack: false };
    }
    planIds = matchedSingles.map((p) => p.id);
    planLabel = matchedSingles.map((p) => p.name).join(" · ");
    catalogPrice = matchedSingles.reduce((sum, p) => sum + p.price, 0);
  }

  const requestedReduction = Math.max(0, Math.round(input.reductionDh ?? 0));
  const reductionDh = catalogPrice > 1 ? Math.min(requestedReduction, catalogPrice - 1) : 0;
  const monthlyTotal = Math.max(1, catalogPrice - reductionDh);

  return {
    planIds,
    planLabel,
    isPack,
    packName,
    catalogPrice,
    reductionDh,
    monthlyTotal,
    subjectIds: uniqueIds,
    perSubjectPrice,
  };
}
