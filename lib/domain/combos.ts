/** Une matière seule, avec son prix. */
type Item = { id: string; name: string; kind: "subject" | "pack"; price_dh: number; active: boolean; subjects: { id: string; code: string }[] };
export type Combo = { subjectIds: string[]; name: string; /** La somme des matières : le prix de deux matières, et une proposition pour trois. */ sum: number };

/** Au-delà de quatre matières la liste serait trop longue : on coche les matières une par une. */
const MAX_SUBJECTS = 4;
const ORDER = ["MATH", "PC", "FR", "SVT"];
const rank = (code: string) => (ORDER.includes(code) ? ORDER.indexOf(code) : ORDER.length);
export const comboKey = (ids: string[]): string => [...new Set(ids)].sort().join("|");

/** Les combinaisons de deux ou trois matières qui manquent à un niveau. Une formule arrêtée par l'administrateur n'est pas reproposée. */
export function missingCombos(levelPlans: Item[]): Combo[] {
  const singles = levelPlans.filter((plan) => plan.active && plan.kind === "subject" && plan.subjects.length === 1)
    .filter((plan, index, all) => all.findIndex((other) => other.subjects[0].id === plan.subjects[0].id) === index)
    .sort((a, b) => rank(a.subjects[0].code) - rank(b.subjects[0].code) || a.name.localeCompare(b.name));
  if (singles.length < 2 || singles.length > MAX_SUBJECTS) return [];
  const known = new Set(levelPlans.filter((plan) => plan.kind === "pack").map((plan) => comboKey(plan.subjects.map((subject) => subject.id))));
  return Array.from({ length: 2 ** singles.length }, (_, mask) => singles.filter((_, index) => mask & (1 << index)))
    .filter((set) => set.length === 2 || set.length === 3)
    .map((set) => ({ subjectIds: set.map((plan) => plan.subjects[0].id), name: set.map((plan) => plan.name).join(" + "), sum: set.reduce((sum, plan) => sum + plan.price_dh, 0) }))
    .filter((combo) => !known.has(comboKey(combo.subjectIds)))
    .sort((a, b) => a.subjectIds.length - b.subjectIds.length);
}
