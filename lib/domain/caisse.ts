/** Premier jour compté dans la caisse (les encaissements de novembre sont des copies de décembre). */
export const CAISSE_START = "2026-12-01";
/** Argent présent dans la caisse au matin de CAISSE_START. */
export const CAISSE_OPENING_DH = 0;
/** Catégorie de charge réservée aux salaires des profs. */
export const SALARY_CATEGORY_CODE = "salaries";
export const CAISSE_WINDOW_DAYS = 30;

type Movement = { amount: number; paidOn: string; voided: boolean };
export type CaisseEntry = Movement & { studentId: string };
export type CaisseExpense = Movement & { categoryCode: string | null };
export type CaissePayout = Movement;

export type CaisseSummary = {
  today: { entrees: number; sorties: number; reste: number };
  period: {
    from: string;
    to: string;
    caisse: number;
    entrees: number;
    /** Charges payées, hors salaires. */
    sorties: number;
    /** Versements aux profs + charges classées « Salaires profs ». */
    salaires: number;
    benefice: number;
    elevesPayes: number;
  };
};

export function shiftDay(iso: string, delta: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + delta)).toISOString().slice(0, 10);
}

/**
 * Chaque mouvement est compté une seule fois : une charge est soit une sortie, soit un salaire.
 * Les opérations annulées, futures ou antérieures au départ de la caisse sont ignorées.
 */
export function computeCaisse(input: {
  today: string;
  entries: CaisseEntry[];
  expenses: CaisseExpense[];
  payouts: CaissePayout[];
  start?: string;
  opening?: number;
}): CaisseSummary {
  const { today, start = CAISSE_START, opening = CAISSE_OPENING_DH } = input;
  const windowStart = shiftDay(today, -(CAISSE_WINDOW_DAYS - 1));
  const from = windowStart > start ? windowStart : start;

  const counted = <T extends Movement>(rows: T[]) =>
    rows.filter((row) => !row.voided && row.paidOn >= start && row.paidOn <= today);
  const total = (rows: Movement[], since: string) =>
    rows.reduce((sum, row) => (row.paidOn >= since ? sum + row.amount : sum), 0);

  const entries = counted(input.entries);
  const expenses = counted(input.expenses);
  const charges = expenses.filter((row) => row.categoryCode !== SALARY_CATEGORY_CODE);
  const salaries: Movement[] = [
    ...counted(input.payouts),
    ...expenses.filter((row) => row.categoryCode === SALARY_CATEGORY_CODE),
  ];

  const entreesToday = total(entries, today);
  const sortiesToday = total(charges, today) + total(salaries, today);
  const entrees = total(entries, from);
  const sorties = total(charges, from);
  const salaires = total(salaries, from);

  return {
    today: { entrees: entreesToday, sorties: sortiesToday, reste: entreesToday - sortiesToday },
    period: {
      from,
      to: today,
      caisse: opening + total(entries, start) - total(charges, start) - total(salaries, start),
      entrees,
      sorties,
      salaires,
      benefice: entrees - sorties - salaires,
      elevesPayes: new Set(entries.filter((row) => row.paidOn >= from).map((row) => row.studentId)).size,
    },
  };
}
