import type { InstallmentStatus, SharePolicy } from "@/lib/domain/billing";
import { SHARE_POLICY_LABELS } from "@/lib/domain/billing";
import type { Role } from "@/lib/roles";

export function formatDh(amount: number): string {
  const formatted = new Intl.NumberFormat("fr-MA", {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return `${formatted}\u00a0DH`;
}

export function initials(firstName: string, lastName: string): string {
  const first = firstName.trim().charAt(0);
  const last = lastName.trim().charAt(0);
  return `${first}${last}`.toUpperCase();
}

export function fullName(firstName: string, lastName: string): string {
  return `${lastName} ${firstName}`.trim();
}

export function statusLabel(status: InstallmentStatus): string {
  switch (status) {
    case "paid":
      return "Soldé";
    case "partial":
      return "Partiel";
    case "overdue":
      return "En retard";
    default:
      return "À venir";
  }
}

export function roleLabel(role: Role): string {
  switch (role) {
    case "admin":
      return "Administrateur";
    case "secretary":
      return "Secrétaire";
    default:
      return "Associé";
  }
}

export function policyLabel(policy: SharePolicy): string {
  return SHARE_POLICY_LABELS[policy];
}

export function methodLabel(method: string): string {
  switch (method) {
    case "cash":
      return "Espèces";
    case "transfer":
      return "Virement";
    case "check":
      return "Chèque";
    default:
      return method;
  }
}

export function dbMessage(error: { message?: string } | null | undefined): string {
  const raw = error?.message?.trim() ?? "";
  if (!raw) return "L'opération n'a pas abouti.";
  const line = raw.replace(/^.*ERROR:\s*/i, "").split("\n")[0].trim();
  if (/42501|permission denied|row-level security/i.test(raw)) return "Accès refusé.";
  if (line.length > 0 && line.length < 200 && !/syntax error|column |relation /i.test(line)) {
    return line;
  }
  return "L'opération n'a pas abouti.";
}
