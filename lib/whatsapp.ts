/** Convertit un numéro marocain (06…, 07…, +212…) en format international sans « + ». */
export function whatsappNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (/^0[5-7]\d{8}$/.test(digits)) return `212${digits.slice(1)}`;
  if (/^212[5-7]\d{8}$/.test(digits)) return digits;
  return null;
}

/** Lien wa.me prérempli ; null si le numéro n'est pas exploitable. */
export function whatsappLink(raw: string | null | undefined, message: string): string | null {
  const number = whatsappNumber(raw);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
