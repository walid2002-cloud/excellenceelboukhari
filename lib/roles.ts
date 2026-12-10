export type Role = "admin" | "secretary" | "associate";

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
