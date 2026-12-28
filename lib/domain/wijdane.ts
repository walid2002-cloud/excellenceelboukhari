/** Élèves de « وجدان أكاديمي », l'autre centre où enseigne M. Elboukhari : des noms à voir, rien d'autre. */
export type WijdaneStudent = { name: string; /** Nom mal lu sur la feuille : à vérifier. */ check: boolean };

export const MAX_STUDENTS = 600;
const NUMBERED = /^\s*[0-9٠-٩]{1,4}\s*[.)\-–ـ:]+\s*/;
const MARK = /\s*[(（]\s*[؟?]\s*[)）]\s*/g;
const HEADING = /^(الكروب|المجموعة|الورقة|groupe)\s*[0-9٠-٩]+/i;

const toStudent = (line: string): WijdaneStudent => ({
  name: line.replace(NUMBERED, "").replace(MARK, " ").replace(/\s+/g, " ").trim().slice(0, 80),
  check: line.search(MARK) >= 0,
});

/**
 * Lit une liste collée, en un seul groupe. Avec des numéros (« 12. Nom »), seules les lignes numérotées comptent.
 * Sans numéros, chaque ligne est un nom, sauf les titres (« الكروب 2 »). « (؟) » = nom à vérifier.
 */
export function parseWijdane(text: string): WijdaneStudent[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !HEADING.test(line));
  const numbered = lines.filter((line) => NUMBERED.test(line));
  return (numbered.length * 2 > lines.length ? numbered : lines).map(toStudent).filter((student) => student.name);
}

/** L'inverse : la liste telle qu'on la modifie. */
export const writeWijdane = (students: WijdaneStudent[]): string =>
  students.map((student) => (student.check ? `${student.name} (؟)` : student.name)).join("\n");
