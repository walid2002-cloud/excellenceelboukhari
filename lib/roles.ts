export type Role = "admin" | "secretary" | "associate" | "absences" | "kiosk" | "viewer";

/** Compte partagé « Espace élèves » : recherche, nom et photo seulement. */
export function isKiosk(role: Role): boolean {
  return role === "kiosk";
}

/** Page d'accueil selon le compte : certains rôles n'ont qu'une seule page. */
export function homeFor(role: Role): string {
  if (role === "kiosk") return "/espace-eleves";
  if (role === "viewer") return "/chouf";
  if (role === "absences") return "/absences";
  return "/";
}

export function isStaff(role: Role): boolean {
  return role === "admin" || role === "secretary";
}

export function canManageCenter(role: Role): boolean {
  return role === "admin";
}

export function canSeePayroll(role: Role): boolean {
  return role === "admin" || role === "associate";
}

export function canExportFinance(role: Role): boolean {
  return role === "admin" || role === "associate" || role === "secretary";
}

export function canSeeCharges(role: Role): boolean {
  return role === "admin" || role === "associate";
}

export function canManageCharges(role: Role): boolean {
  return role === "admin";
}

export function canManageTeachers(role: Role): boolean {
  return role === "admin";
}

/** Prise des absences et modification des numéros parents. */
export function canTakeAttendance(role: Role): boolean {
  return role === "admin" || role === "secretary" || role === "absences";
}

/** Suivi des professeurs (sans salaires) : élèves payés / non payés. */
export function canSeeTeacherFollowUp(role: Role): boolean {
  return role === "admin" || role === "secretary";
}
