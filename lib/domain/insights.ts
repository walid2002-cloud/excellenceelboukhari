export type MoneyRow = { amount: number; paidOn: string };
export type MoneyTrend = {
  /** Argent reçu par mois, du plus ancien au plus récent, sans les mois vides du début. */
  months: { month: string; amount: number }[];
  /** Argent reçu par tranche de jours du mois choisi : 1–7, 8–14, 15–21, 22–fin. */
  weeks: { from: number; to: number; amount: number }[];
  /** Mois précédent, arrêté au même jour si le mois choisi est en cours : on compare des périodes égales. */
  previousAmount: number;
  /** Jour d'arrêt de la comparaison (mois en cours seulement). */
  untilDay: number | null;
};

const sum = (rows: MoneyRow[]) => rows.reduce((total, row) => total + row.amount, 0);

export function moneyTrend(byMonth: { month: string; rows: MoneyRow[] }[], today: string): MoneyTrend {
  const current = byMonth[byMonth.length - 1];
  const previous = byMonth[byMonth.length - 2];
  const untilDay = current.month.slice(0, 7) === today.slice(0, 7) ? Number(today.slice(8, 10)) : null;
  const day = (row: MoneyRow) => Number(row.paidOn.slice(8, 10));
  const months = byMonth.map(({ month, rows }) => ({ month, amount: sum(rows) }));
  const first = months.findIndex((item) => item.amount > 0);
  const last = new Date(Date.UTC(Number(current.month.slice(0, 4)), Number(current.month.slice(5, 7)), 0)).getUTCDate();
  return {
    months: first < 0 ? [] : months.slice(first),
    weeks: [[1, 7], [8, 14], [15, 21], [22, last]].map(([from, to]) => ({
      from, to, amount: sum(current.rows.filter((row) => day(row) >= from && day(row) <= to)),
    })),
    previousAmount: sum((previous?.rows ?? []).filter((row) => untilDay === null || day(row) <= untilDay)),
    untilDay,
  };
}

/** Largeur ou hauteur d'une barre en % ; une petite valeur reste visible. */
export function barSize(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(4, Math.min(100, (value / max) * 100));
}
