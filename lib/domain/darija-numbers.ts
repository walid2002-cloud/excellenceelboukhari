const UNITS = ["", "واحد", "جوج", "تلاتة", "ربعة", "خمسة", "ستة", "سبعة", "تمنية", "تسعة"];
const TEENS = ["عشرة", "حضاش", "طناش", "تلطاش", "ربعطاش", "خمسطاش", "سطاش", "سبعطاش", "تمنطاش", "تسعطاش"];
const TENS = ["", "", "عشرين", "تلاتين", "ربعين", "خمسين", "ستين", "سبعين", "تمانين", "تسعين"];
const HUNDREDS = ["", "مية", "ميتين", "تلت مية", "ربع مية", "خمس مية", "ست مية", "سبع مية", "تمن مية", "تسع مية"];
/** « تلت آلاف », « عشر آلاف » : forme courte devant آلاف. */
const SHORT = ["", "", "", "تلت", "ربع", "خمس", "ست", "سبع", "تمن", "تسع", "عشر"];

function belowThousand(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds) parts.push(HUNDREDS[hundreds]);
  if (rest >= 20) parts.push(rest % 10 ? `${UNITS[rest % 10]} و${TENS[Math.floor(rest / 10)]}` : TENS[rest / 10]);
  else if (rest >= 10) parts.push(TEENS[rest - 10]);
  else if (rest) parts.push(UNITS[rest]);
  return parts.join(" و");
}

function scale(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n <= 10) return `${SHORT[n]} ${few}`;
  return `${belowThousand(n)} ${many}`;
}

/** Nombre entier en darija, tel qu'on le dit : 29 002 → « تسعة وعشرين ألف وجوج ». */
export function numberToDarija(value: number): string {
  const n = Math.round(Math.abs(value));
  if (n === 0) return "صفر";
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions) parts.push(scale(millions, "مليون", "جوج مليون", "ملايين", "مليون"));
  if (thousands) parts.push(scale(thousands, "ألف", "ألفين", "آلاف", "ألف"));
  if (rest) parts.push(belowThousand(rest));
  return `${value < 0 ? "ناقص " : ""}${parts.join(" و")}`;
}

/** Montant à lire à voix haute : « جوج دراهم », « خمسطاش ألف درهم ». */
export function dirhamsInDarija(value: number): string {
  const n = Math.round(Math.abs(value));
  if (n === 1) return value < 0 ? "ناقص درهم واحد" : "درهم واحد";
  const tail = n % 100;
  const unit = tail >= 2 && tail <= 10 ? "دراهم" : "درهم";
  return `${numberToDarija(value)} ${unit}`;
}
