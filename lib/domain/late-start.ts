import { monthEnd } from "@/lib/dates";

/**
 * Inscrit à partir du 26 : son premier paiement porte sur le mois suivant, mais l'argent entre ce mois-ci.
 * Il compte donc dans le mois où il a payé, chez son prof aussi, et plus dans le suivant.
 * Avant décembre 2026 les salaires sont déjà donnés : on n'y touche pas.
 */
export const LATE_START_FROM = "2026-12-01";

export function startsLateIn(enrolledOn: string, month: string): boolean {
  return month >= LATE_START_FROM && enrolledOn >= `${month.slice(0, 7)}-26` && enrolledOn <= monthEnd(month);
}
