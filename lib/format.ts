import type { InstallmentStatus, SharePolicy } from "@/lib/domain/billing";
import { SHARE_POLICY_LABELS } from "@/lib/domain/billing";
import { getMessages, type Locale } from "@/lib/i18n/core";
import { darijaDbMessage } from "@/lib/db-errors";
import type { Role } from "@/lib/roles";

export function formatDh(amount: number, locale: Locale = "ar"): string {
  // fr-FR : milliers séparés par une espace (4 400 DH), comme partout dans l'appli.
  const formatted = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 0,
  })
    .format(Math.round(amount))
    .replace(/\u202f/g, "\u00a0");
  // Isolé de gauche à droite : le signe moins reste à gauche du nombre.
  return locale === "ar" ? `${amount < 0 ? `\u2066${formatted}\u2069` : formatted}\u00a0درهم` : `${formatted}\u00a0DH`;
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
export function levelLabel(code: string, locale: Locale = "ar"): string {
  const levels = getMessages(locale).levels as Record<string, string>;
  return levels[code] ?? code;
}

export function statusLabel(status: InstallmentStatus, locale: Locale = "ar"): string {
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

export function roleLabel(role: Role, locale: Locale = "ar"): string {
  return getMessages(locale).roles[role];
}

export function policyLabel(policy: SharePolicy, locale: Locale = "ar"): string {
  const translated = getMessages(locale).settings.policies[policy];
  return translated || SHARE_POLICY_LABELS[policy];
}

export function methodLabel(method: string, locale: Locale = "ar"): string {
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

const EXPENSE_LABELS: Record<string, string> = {
  rent: "الكرا", utilities: "الما والضو", internet: "الأنترنيت", supplies: "الأدوات", cleaning: "التنظيف",
  ads: "الإشهار", maintenance: "الإصلاح", other: "حوايج آخرين", salaries: "خلصة الأساتذة",
};

/** Types de charges livrés avec l'application ; ceux ajoutés à la main gardent leur nom. */
export function expenseLabel(code: string, name: string): string {
  return EXPENSE_LABELS[code] ?? name;
}

export function dbMessage(error: { message?: string } | null | undefined): string {
  const raw = error?.message?.trim() ?? "";
  if (!raw) return "ما نجحاتش العملية. عاود.";
  const line = raw.replace(/^.*ERROR:\s*/i, "").split("\n")[0].trim();
  if (/42501|permission denied|row-level security/i.test(raw)) return "ما عندكش الحق.";
  const known = darijaDbMessage(line);
  if (known) return known;
  if (line.length > 0 && line.length < 200 && !/syntax error|column |relation /i.test(line)) {
    return line;
  }
  return "ما نجحاتش العملية. عاود.";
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

const CODE_QUERY = /^(c|tc|1bac|2bac|el)?([0-9a-f]{1,4})$/;

/**
 * La recherche ressemble-t-elle à un identifiant élève ? « c001 », « C-0001 », « 2bac 12 », « 0004 ».
 * Il faut au moins un chiffre, pour ne pas confondre avec un début de nom.
 */
export function parseStudentCodeQuery(query: string): { prefix: string | null; suffix: string } | null {
  const compact = query.toLowerCase().replace(/[\s\-_.]/g, "");
  const match = compact.match(CODE_QUERY);
  if (!match || !/\d/.test(match[2])) return null;
  return { prefix: match[1] ?? null, suffix: match[2] };
}

/** Vrai si l'identifiant de l'élève correspond à la recherche (« c001 » trouve C-0001). */
export function matchesStudentCode(id: string, levelCode: string | null | undefined, query: string): boolean {
  const parsed = parseStudentCodeQuery(query);
  if (!parsed) return false;
  const code = studentCode(id, levelCode).toLowerCase();
  const [prefix, tail] = code.split("-");
  if (parsed.prefix && parsed.prefix !== prefix) return false;
  return tail === parsed.suffix.padStart(4, "0") || (parsed.suffix.length >= 2 && tail.endsWith(parsed.suffix));
}
