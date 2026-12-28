/** Élèves de « وجدان أكاديمي », l'autre centre où enseigne M. Elboukhari : des noms à voir, rien d'autre. */
export type WijdaneStudent = { name: string; /** Nom mal lu sur la feuille : à vérifier. */ check: boolean };
export type WijdaneGroup = WijdaneStudent[];

export const MAX_STUDENTS = 600;
const NUMBERED = /^\s*[0-9٠-٩]{1,4}\s*[.)\-–ـ:]+\s*/;
const MARK = /\s*[(（]\s*[؟?]\s*[)）]\s*/g;
const HEADING = /^(الكروب|المجموعة|الورقة|groupe)\s*[0-9٠-٩]+/i;

const toStudent = (line: string): WijdaneStudent => ({
  name: line.replace(NUMBERED, "").replace(MARK, " ").replace(/\s+/g, " ").trim().slice(0, 80),
  check: line.search(MARK) >= 0,
});

/**
 * Lit une liste collée. Avec des numéros (« 12. Nom »), seules les lignes numérotées comptent et un nouveau « 1. »
 * ouvre un groupe. Sans numéros, chaque ligne est un nom et « الكروب 2 » ouvre un groupe. « (؟) » = nom à vérifier.
 */
export function parseWijdane(text: string): WijdaneGroup[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const names = lines.filter((line) => !HEADING.test(line));
  const numbered = names.filter((line) => NUMBERED.test(line)).length * 2 > names.length;
  const groups: WijdaneGroup[] = [[]];
  for (const line of lines) {
    if (HEADING.test(line)) {
      groups.push([]);
      continue;
    }
    if (numbered) {
      if (!NUMBERED.test(line)) continue;
      if (/^[1١]\s*[.)\-–ـ:]/.test(line)) groups.push([]);
    }
    const student = toStudent(line);
    if (student.name) groups[groups.length - 1].push(student);
  }
  return groups.filter((group) => group.length > 0);
}

/** L'inverse : la liste telle qu'on la modifie. */
export const writeWijdane = (groups: WijdaneGroup[]): string =>
  groups.map((group, index) => [`الكروب ${index + 1}`, ...group.map((student) => (student.check ? `${student.name} (؟)` : student.name))].join("\n")).join("\n\n");
