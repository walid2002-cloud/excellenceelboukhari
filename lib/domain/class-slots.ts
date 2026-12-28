/**
 * Groupes d'horaire d'une même classe (même prof, même matière) : l'élève choisit le sien.
 * Ils sont rattachés au groupe principal de la matière : paie et listes des profs ne voient que lui.
 */
export type ClassSlot = { id: string; levelCode: string; subjectCode: string; number: number; days: string; weekday: number; start: string; end: string };

const SVT_2BAC = { levelCode: "2BAC", subjectCode: "SVT", days: "الثلاثاء والجمعة", weekday: 2 };

export const CLASS_SLOTS: ClassSlot[] = [
  { ...SVT_2BAC, id: "42000000-0000-4000-8000-000000000001", number: 1, start: "18:30", end: "20:00" },
  { ...SVT_2BAC, id: "42000000-0000-4000-8000-000000000002", number: 2, start: "20:00", end: "21:30" },
];

export const slotById = (id: string | null | undefined): ClassSlot | null => CLASS_SLOTS.find((slot) => slot.id === id) ?? null;

export const slotsFor = (levelCode: string, subjectCodes: string[]): ClassSlot[] =>
  CLASS_SLOTS.filter((slot) => slot.levelCode === levelCode && subjectCodes.includes(slot.subjectCode));

/** La matière à groupes de ce niveau que l'élève ne suit pas : il n'a alors rien à choisir. */
export const missingSlotSubject = (levelCode: string, subjectCodes: string[]): string | null =>
  CLASS_SLOTS.find((slot) => slot.levelCode === levelCode && !subjectCodes.includes(slot.subjectCode))?.subjectCode ?? null;

type Grouped = { id: string; levelCode: string; subjectCode: string };

/** Le groupe principal d'un groupe d'horaire ; un groupe ordinaire est son propre groupe principal. */
export function mainGroupId(groupId: string, groups: Grouped[]): string {
  const slot = slotById(groupId);
  if (!slot) return groupId;
  return groups.find((group) => !slotById(group.id) && group.levelCode === slot.levelCode && group.subjectCode === slot.subjectCode)?.id ?? groupId;
}

/**
 * « Gratuit » : l'élève est dans la classe du propriétaire (SVT 2BAC) sans aucune inscription payante.
 * Sans inscription, il n'a ni échéance, ni retard, ni part de prof. Rend la matière suivie, sinon null.
 */
export function freeSubject(input: { levelCode: string; enrollments: number; inClass: boolean }): string | null {
  if (input.enrollments > 0 || !input.inClass) return null;
  return CLASS_SLOTS.find((slot) => slot.levelCode === input.levelCode)?.subjectCode ?? null;
}

/** Seule la classe du propriétaire peut être gratuite : ailleurs, un prof attend sa part. */
export const canBeFree = (levelCode: string, subjectCodes: string[]): boolean =>
  subjectCodes.length === 1 && CLASS_SLOTS.some((slot) => slot.levelCode === levelCode && slot.subjectCode === subjectCodes[0]);
