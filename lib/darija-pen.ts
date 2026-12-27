import fontkit from "@pdf-lib/fontkit";
import { appendBezierCurve, clip, closePath, endPath, moveTo, popGraphicsState, pushGraphicsState, rgb, type PDFDocument, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { asset } from "@/lib/pdf";

export const hex = (value: string) => rgb(parseInt(value.slice(0, 2), 16) / 255, parseInt(value.slice(2, 4), 16) / 255, parseInt(value.slice(4, 6), 16) / 255);
export const NIGHT = hex("1b1764"), WHITE = hex("ffffff"), SOFT = hex("555178"), LINE = hex("dfddf2"), MIST = hex("f6f5ff"), RED = hex("a62b14"), GREEN = hex("0b5c43"), BLUE = hex("1d4ed8"), GOLD = hex("fdb944");

const AR = "\\u0600-\\u06FF\\u0750-\\u077F";
/** Morceaux d'une phrase de droite à gauche : arabe, bloc latin ou chiffres (calcul compris), signes seuls. */
const LATIN = `(?![${AR}])[\\p{L}\\p{N}]`;
const RUNS = new RegExp(`[${AR}]+(?: +[${AR}]+)*|${LATIN}(?:[^${AR}():]*${LATIN})?|.`, "gu");
export const splitRuns = (text: string): string[] => text.normalize("NFC").replace(/\s+/g, " ").match(RUNS) ?? [];
const MIRROR: Record<string, string> = { "(": ")", ")": "(" };
const isArabic = new RegExp(`[${AR}]`);

/** « 17 517 » : espace simple, chaque police le possède. */
export const amount = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, " ");

/** De quoi écrire en darija et poser des photos rondes dans un PDF. */
export async function darijaPen(pdf: PDFDocument) {
  pdf.registerFontkit(fontkit);
  const embed = (file: string) => pdf.embedFont(asset(`assets/fonts/${file}`), { subset: true });
  const [arRegular, arBold, regular, bold, logo] = await Promise.all([
    embed("Tajawal-Regular.ttf"), embed("Tajawal-Bold.ttf"), embed("Poppins-Regular.ttf"), embed("Poppins-SemiBold.ttf"),
    pdf.embedPng(asset("public/brand/logo.png")),
  ]);

  const known = new Map<PDFFont, Set<number>>([arRegular, arBold, regular, bold].map((font) => [font, new Set(font.getCharacterSet())]));
  const clean = (font: PDFFont, text: string) => [...text].filter((char) => known.get(font)!.has(char.codePointAt(0)!)).join("");
  type Style = { size?: number; strong?: boolean; color?: RGB };
  const runsOf = (text: string, { size = 9.5, strong = false }: Style) =>
    splitRuns(text).map((run) => {
      const arabic = isArabic.test(run);
      const font = arabic ? (strong ? arBold : arRegular) : strong ? bold : regular;
      // Poppins paraît plus grande que Tajawal : on la réduit un peu.
      const runSize = arabic ? size * 1.12 : size;
      const value = clean(font, MIRROR[run] ?? run);
      return { value, font, size: runSize, width: value ? font.widthOfTextAtSize(value, runSize) : 0 };
    });
  const widthOf = (text: string, style: Style) => runsOf(text, style).reduce((sum, run) => sum + run.width, 0);
  /** Écrit de droite à gauche à partir de « right » ; coupe avec « … » si c'est trop long. */
  const write = (page: PDFPage, text: string, right: number, y: number, style: Style = {}, max = Infinity) => {
    let shown = text;
    if (widthOf(shown, style) > max) {
      while (shown.length > 1 && widthOf(`${shown}…`, style) > max) shown = shown.slice(0, -1).trimEnd();
      shown += "…";
    }
    let x = right;
    for (const run of runsOf(shown, style)) {
      x -= run.width;
      if (run.value.trim()) page.drawText(run.value, { x, y, size: run.size, font: run.font, color: style.color ?? NIGHT });
    }
  };

  const images = new Map<Uint8Array, Awaited<ReturnType<PDFDocument["embedJpg"]>> | null>();
  /** Photo ronde de l'élève, ou un petit dessin s'il n'en a pas. */
  const face = async (page: PDFPage, bytes: Uint8Array | undefined, cx: number, cy: number, r: number) => {
    if (bytes && !images.has(bytes)) images.set(bytes, await pdf.embedJpg(bytes).catch(() => null));
    const image = bytes ? images.get(bytes) : null;
    const k = r * 0.5523, u = r / 14;
    page.pushOperators(
      pushGraphicsState(), moveTo(cx + r, cy),
      appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r), appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
      appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r), appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
      closePath(), clip(), endPath(),
    );
    if (image) page.drawImage(image, { x: cx - r, y: cy - r, width: r * 2, height: r * 2 });
    else {
      page.drawCircle({ x: cx, y: cy, size: r, color: LINE });
      page.drawCircle({ x: cx, y: cy + 3 * u, size: 4.6 * u, color: WHITE });
      page.drawCircle({ x: cx, y: cy - 12 * u, size: 9 * u, color: WHITE });
    }
    page.pushOperators(popGraphicsState());
  };
  return { write, widthOf, face, logo };
}
