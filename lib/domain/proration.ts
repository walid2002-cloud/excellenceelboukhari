import { shiftMonth } from "@/lib/dates";

/** Règle de facturation selon la date d'inscription ou d'ajout d'une matière (identique à public.billing_rule). */
export type BillingRule = "full" | "half" | "two_months";

export type Proration = {
  rule: BillingRule;
  /** Pourcentage du tarif mensuel facturé sur le premier mois. */
  pct: 100 | 50;
  /** Mois de la date (AAAA-MM-01). */
  month: string;
  /** Premier mois facturé (le mois suivant après le 25). */
  billedMonth: string;
  /** Mois couverts par ce premier paiement. */
  coveredMonths: string[];
  /** Phrase courte pour l'écran. */
  label: string;
};

export function prorationFor(dateIso: string): Proration {
  const day = Number(dateIso.slice(8, 10));
  const month = `${dateIso.slice(0, 7)}-01`;
  if (day >= 26) {
    const next = shiftMonth(month, 1);
    return {
      rule: "two_months",
      pct: 100,
      month,
      billedMonth: next,
      coveredMonths: [month, next],
      label: "من 26 حتى لآخر الشهر: ثمن واحد على آخر الشهر والشهر الجاي كامل",
    };
  }
  if (day >= 15) {
    return { rule: "half", pct: 50, month, billedMonth: month, coveredMonths: [month], label: "من 15 حتى ل 25: نص الثمن" };
  }
  return { rule: "full", pct: 100, month, billedMonth: month, coveredMonths: [month], label: "من 1 حتى ل 14: الثمن كامل" };
}

/** Montant facturé pour le premier mois (même arrondi que Postgres : au dirham le plus proche). */
export function firstMonthAmount(monthly: number, proration: Proration): number {
  if (monthly <= 0) return 0;
  if (proration.pct === 100) return monthly;
  return Math.max(1, Math.round((monthly * proration.pct) / 100));
}

export function ruleShortLabel(rule: BillingRule): string {
  if (rule === "half") return "نص الثمن";
  if (rule === "two_months") return "على جوج شهورة";
  return "كامل";
}
