export type Role = "admin" | "secretary" | "associate" | "absences" | "kiosk";

/** Compte partagé « Espace élèves » : recherche, nom et photo seulement. */
export function isKiosk(role: Role): boolean {
  return role === "kiosk";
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
