import type { InstallmentStatus, SharePolicy } from "@/lib/domain/billing";
import { SHARE_POLICY_LABELS } from "@/lib/domain/billing";
import { getMessages, type Locale } from "@/lib/i18n/core";
import type { Role } from "@/lib/roles";

export function formatDh(amount: number, locale: Locale = "fr"): string {
  const tag = locale === "ar" ? "ar-MA" : "fr-MA";
  const formatted = new Intl.NumberFormat(tag, {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return locale === "ar" ? `${formatted}\u00a0د.م.` : `${formatted}\u00a0DH`;
}

export function initials(firstName: string, lastName: string): string {
  const first = firstName.trim().charAt(0);
  const last = lastName.trim().charAt(0);
  return `${first}${last}`.toUpperCase();
}

export function fullName(firstName: string, lastName: string): string {
  return `${lastName} ${firstName}`.trim();
}

/** Libellés des niveaux du centre. */
export function levelLabel(code: string, locale: Locale = "fr"): string {
  const levels = getMessages(locale).levels as Record<string, string>;
  return levels[code] ?? code;
}

export function statusLabel(status: InstallmentStatus, locale: Locale = "fr"): string {
  const m = getMessages(locale).status;
  switch (status) {
    case "paid":
      return m.paid;
    case "overdue":
      return m.overdue;
    case "partial":
    default:
      return m.partial;
  }
}

export function roleLabel(role: Role, locale: Locale = "fr"): string {
  return getMessages(locale).roles[role];
}

export function policyLabel(policy: SharePolicy, locale: Locale = "fr"): string {
  const translated = getMessages(locale).settings.policies[policy];
  return translated || SHARE_POLICY_LABELS[policy];
}

export function methodLabel(method: string, locale: Locale = "fr"): string {
  const m = getMessages(locale).methods;
  switch (method) {
    case "cash":
      return m.cash;
    case "transfer":
      return m.transfer;
    case "check":
      return m.check;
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

const STUDENT_CODE_PREFIX: Record<string, string> = {
  "3AC": "C",
  TCS: "TC",
  "1BAC": "1BAC",
  "2BAC": "2BAC",
};

/** Identifiant court affiché : préfixe du niveau + 4 derniers caractères (ex. C-0004, 2BAC-0012). */
export function studentCode(id: string, levelCode?: string | null): string {
  const clean = id.replace(/-/g, "").toUpperCase();
  const prefix = (levelCode && STUDENT_CODE_PREFIX[levelCode]) || "EL";
  return `${prefix}-${clean.slice(-4)}`;
}
