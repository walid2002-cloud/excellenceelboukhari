/** Solde de trésorerie sur dates réelles : encaissements − rémunérations versées − charges payées. */
export function cashBalance(collected: number, teacherPaid: number, chargesPaid: number): number {
  return collected - teacherPaid - chargesPaid;
}

export function expenseRemaining(amountDue: number, paid: number): number {
  return Math.max(0, amountDue - paid);
}

/**
 * Résultat du mois. Un salaire saisi dans les charges fait déjà partie de la paie des profs :
 * on l'enlève des charges pour ne pas le compter deux fois. S'il n'est relié à aucun prof, il s'ajoute à la paie.
 */
export function monthResult(input: { collected: number; salaries: number; allCharges: number; salaryCharges: number; unassignedSalaries: number }) {
  const salaires = input.salaries + input.unassignedSalaries;
  const charges = input.allCharges - input.salaryCharges;
  return { recettes: input.collected, salaires, charges, net: input.collected - salaires - charges };
}
