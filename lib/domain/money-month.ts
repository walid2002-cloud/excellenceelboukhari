import { shiftMonth } from "@/lib/dates";

/** Premier mois suivi avec le choix du mois. Avant, l'argent reste compté au jour où il est entré. */
export const FIRST_MANAGED_MONTH = "2026-12-01";
/** Jour où l'administrateur a commencé à choisir lui-même le mois de chaque paiement. */
export const MONTH_CHOICE_FROM = "2026-12-30";

/** Le mois où un paiement est compté : celui choisi par l'administrateur, pas le jour où l'argent est entré. */
export function moneyMonth(paidOn: string, periodMonth: string): string {
  if (paidOn < FIRST_MANAGED_MONTH) return `${paidOn.slice(0, 7)}-01`;
  if (paidOn < MONTH_CHOICE_FROM && periodMonth < FIRST_MANAGED_MONTH) return FIRST_MANAGED_MONTH;
  return periodMonth;
}

/** Le jour d'un paiement ramené dans le mois où il est compté (payé en avance : le 1er ; payé après : le dernier jour). */
export function dayInMonth(paidOn: string, month: string, lastDay: string): string {
  return paidOn < month ? month : paidOn > lastDay ? lastDay : paidOn;
}

/** Mois proposé pour un nouvel élève : le mois ouvert, ou le suivant à partir du 22. L'administrateur peut toujours changer. */
export function monthForNew(today: string, working: string): string {
  const month = `${today.slice(0, 7)}-01`;
  const natural = Number(today.slice(8, 10)) >= 22 ? shiftMonth(month, 1) : month;
  return natural > working ? natural : working;
}
