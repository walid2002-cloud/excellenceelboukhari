export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Accepts Latin letters (with accents), Arabic letters, spaces, apostrophes, and hyphens.
 */
const VALID_NAME_RE = /^[\p{L}\p{M}\s''’\-]+$/u;

export function validateTeacherName(lastName: string, firstName: string): {
  ok: boolean;
  fullName?: string;
  error?: string;
} {
  const last = lastName.trim().replace(/\s+/g, " ");
  const first = firstName.trim().replace(/\s+/g, " ");
  const fullName = [last, first].filter(Boolean).join(" ");
  if (fullName.length < 2) {
    return { ok: false, error: "Indiquez au moins le nom du professeur (2 caractères minimum)." };
  }
  if (!VALID_NAME_RE.test(fullName)) {
    return {
      ok: false,
      error: "Le nom ne peut contenir que des lettres (français ou arabe), espaces, accents, apostrophes et tirets.",
    };
  }
  return { ok: true, fullName };
}

export function splitTeacherName(fullName: string): { lastName: string; firstName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { lastName: parts[0] ?? "", firstName: "" };
  return { lastName: parts[0], firstName: parts.slice(1).join(" ") };
}

/**
 * Validates optional Moroccan mobile phone numbers: 06..., 07..., +212 6..., +212 7...
 */
export function validateMoroccanPhone(raw: string): {
  ok: boolean;
  formatted: string | null;
  telHref: string | null;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, formatted: null, telHref: null };

  // Strip spaces, dots, hyphens, parentheses
  const compact = trimmed.replace(/[\s.\-()]/g, "");
  let national9: string | null = null;

  if (/^0[67]\d{8}$/.test(compact)) {
    national9 = compact.slice(1); // 6XXXXXXXX or 7XXXXXXXX
  } else if (/^\+212[67]\d{8}$/.test(compact)) {
    national9 = compact.slice(4);
  } else if (/^00212[67]\d{8}$/.test(compact)) {
    national9 = compact.slice(5);
  }

  if (!national9) {
    return {
      ok: false,
      formatted: null,
      telHref: null,
      error: "Numéro marocain invalide. Utilisez le format 06…, 07… ou +212…",
    };
  }

  // Format cleanly: preserve +212 style if user typed +212, otherwise 06 XX XX XX XX
  const formatted = compact.startsWith("+212") || compact.startsWith("00212")
    ? `+212 ${national9[0]} ${national9.slice(1, 3)} ${national9.slice(3, 5)} ${national9.slice(5, 7)} ${national9.slice(7, 9)}`
    : `0${national9[0]}${national9.slice(1, 2)} ${national9.slice(2, 4)} ${national9.slice(4, 6)} ${national9.slice(6, 8)} ${national9.slice(8, 9)}`.replace(
        /^(\d{2}) (\d{2}) (\d{2}) (\d{2}) (\d{2})$/,
        "$1 $2 $3 $4 $5",
      );

  // Cleaner 06 XX XX XX XX format
  const display =
    compact.startsWith("+212") || compact.startsWith("00212")
      ? `+212 ${national9.slice(0, 1)} ${national9.slice(1, 3)} ${national9.slice(3, 5)} ${national9.slice(5, 7)} ${national9.slice(7, 9)}`
      : `0${national9.slice(0, 1)} ${national9.slice(1, 3)} ${national9.slice(3, 5)} ${national9.slice(5, 7)} ${national9.slice(7, 9)}`;

  return {
    ok: true,
    formatted: display,
    telHref: `tel:+212${national9}`,
  };
}

export function phoneToTelHref(phone: string | null): string | null {
  if (!phone) return null;
  const parsed = validateMoroccanPhone(phone);
  if (parsed.telHref) return parsed.telHref;
  const digits = digitsOnly(phone);
  return digits.length >= 6 ? `tel:${phone.replace(/\s+/g, "")}` : null;
}

export function matchesTeacherQuery(teacher: { full_name: string; phone: string | null }, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  if (normalizeSearch(teacher.full_name).includes(q)) return true;
  if (teacher.phone) {
    if (normalizeSearch(teacher.phone).includes(q)) return true;
    const qDigits = digitsOnly(q);
    if (qDigits.length >= 2) {
      const pDigits = digitsOnly(teacher.phone);
      // Match both 06... and 2126... forms
      const pLocal = pDigits.startsWith("212") ? `0${pDigits.slice(3)}` : pDigits;
      const qLocal = qDigits.startsWith("212") ? `0${qDigits.slice(3)}` : qDigits;
      if (pDigits.includes(qDigits) || pLocal.includes(qLocal)) return true;
    }
  }
  return false;
}
