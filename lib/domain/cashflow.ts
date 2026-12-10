/** Solde de trésorerie sur dates réelles : encaissements − rémunérations versées − charges payées. */
export function cashBalance(collected: number, teacherPaid: number, chargesPaid: number): number {
  return collected - teacherPaid - chargesPaid;
}

export function expenseRemaining(amountDue: number, paid: number): number {
  return Math.max(0, amountDue - paid);
}
