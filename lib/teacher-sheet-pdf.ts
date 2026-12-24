import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, appendBezierCurve, clip, closePath, endPath, moveTo, popGraphicsState, pushGraphicsState, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { formatDay, formatMonth } from "@/lib/dates";
import { gainForOwner, studentsInDarija, type SimpleTeacher } from "@/lib/domain/simple-overview";
import type { SheetRow } from "@/lib/domain/teacher-sheet";
import { levelLabel } from "@/lib/format";
import { asset } from "@/lib/pdf";

const hex = (value: string) => rgb(parseInt(value.slice(0, 2), 16) / 255, parseInt(value.slice(2, 4), 16) / 255, parseInt(value.slice(4, 6), 16) / 255);
const NIGHT = hex("1b1764"), WHITE = hex("ffffff"), SOFT = hex("555178"), LINE = hex("dfddf2"), MIST = hex("f6f5ff"), RED = hex("a62b14"), GREEN = hex("0b5c43"), BLUE = hex("1d4ed8"), GOLD = hex("fdb944");

const SUBJECTS: Record<string, string> = { MATH: "الماط", PC: "الفيزيك", FR: "الفرنسية", SVT: "SVT", HG: "الاجتماعيات", EI: "الإسلامية" };
const NOTES: Record<SheetRow["status"], string> = {
  paid: "",
  early: "خلّص قبل هاد الشهر",
  partial: "باقي عليه شي حاجة",
  unpaid: "مازال ما خلصش",
  other: "خلاص ديال شهر آخر",
};

const AR = "\\u0600-\\u06FF\\u0750-\\u077F";
/** Morceaux d'une phrase de droite à gauche : arabe, bloc latin ou chiffres (calcul compris), signes seuls. */
const LATIN = `(?![${AR}])[\\p{L}\\p{N}]`;
const RUNS = new RegExp(`[${AR}]+(?: +[${AR}]+)*|${LATIN}(?:[^${AR}():]*${LATIN})?|.`, "gu");
export const splitRuns = (text: string): string[] => text.normalize("NFC").replace(/\s+/g, " ").match(RUNS) ?? [];
const MIRROR: Record<string, string> = { "(": ")", ")": "(" };
const isArabic = new RegExp(`[${AR}]`);

/** « 17 517 » : espace simple, chaque police le possède. */
const amount = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, " ");

export async function teacherSheetPdf(input: { teacher: SimpleTeacher; rows: SheetRow[]; today: string; photos?: Map<string, Uint8Array> }): Promise<Uint8Array> {
  const { teacher, rows, today, photos } = input;
  const month = `${today.slice(0, 7)}-01`;
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${teacher.name} - ${today.slice(0, 7)}`);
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

  const W = 595, H = 842, M = 32, R = W - M;
  const owner = teacher.isOwner;
  const columns = [
    { title: "", width: 22 },
    { title: "التلميذ", width: owner ? 194 : 170 },
    { title: "المستوى", width: owner ? 80 : 68 },
    { title: "شنو كيقرا", width: owner ? 97 : 85 },
    { title: "شحال خلّص", width: owner ? 70 : 65 },
    { title: owner ? "ديالك" : "حصة المادة", width: owner ? 68 : 65 },
    ...(owner ? [] : [{ title: "خلصتو", width: 56 }]),
  ];
  const starts = columns.map((_, index) => R - columns.slice(0, index).reduce((sum, column) => sum + column.width, 0));

  let page!: PDFPage;
  let y = 0;
  const tableHead = () => {
    page.drawRectangle({ x: M, y: y - 8, width: R - M, height: 24, color: NIGHT });
    columns.forEach((column, index) => write(page, column.title, starts[index] - 6, y, { strong: true, color: WHITE, size: 9 }, column.width - 8));
    y -= 26;
  };
  const newPage = (withTable = true) => {
    page = pdf.addPage([W, H]);
    y = H - 46;
    if (withTable) tableHead();
  };

  newPage(false);
  page.drawRectangle({ x: 0, y: H - 104, width: W, height: 104, color: NIGHT });
  const scale = logo.scaleToFit(100, 78);
  page.drawImage(logo, { x: M, y: H - 91, width: scale.width, height: scale.height });
  write(page, `الأستاذ: ${teacher.name}`, R, H - 48, { size: 18, strong: true, color: WHITE }, 400);
  write(page, `${formatMonth(month)} · حتى نهار ${formatDay(today)}`, R, H - 74, { size: 11, color: LINE }, 400);

  const boxes = owner
    ? [{ label: "فلوس تلامذك كاملة ليك", value: gainForOwner(teacher), fill: "e3f6ee", color: GREEN }]
    : [
        { label: "شحال دخّل للسنتر", value: teacher.revenue, fill: "e3f6ee", color: GREEN },
        { label: "الخلصة ديالو", value: teacher.salary, fill: "e6efff", color: BLUE },
        { label: "شحال بقا للسنتر", value: gainForOwner(teacher), fill: "ffe3ad", color: NIGHT },
      ];
  const gap = 10, boxWidth = (R - M - gap * (boxes.length - 1)) / boxes.length;
  boxes.forEach((box, index) => {
    const right = R - index * (boxWidth + gap);
    page.drawRectangle({ x: right - boxWidth, y: H - 180, width: boxWidth, height: 60, color: hex(box.fill) });
    write(page, box.label, right - 12, H - 140, { size: 10.5, color: box.color }, boxWidth - 20);
    write(page, `${box.value < 0 ? "-" : ""}${amount(Math.abs(box.value))} درهم`, right - 12, H - 166, { size: 17, strong: true, color: box.color }, boxWidth - 20);
  });
  write(page, `${studentsInDarija(teacher.students)} · خلصو ${teacher.paidStudents} · مازال ما خلصوش ${teacher.unpaidStudents}`, R, H - 206, { size: 11, strong: true });
  if (!owner && teacher.salaryParts?.length) {
    const sum = teacher.salaryParts.map((part) => `${levelLabel(part.levelCode)} (${part.count} تلميذ × ${part.rate} درهم)`).join(" + ");
    write(page, `الخلصة: ${sum} = ${amount(teacher.salary)} درهم`, R, H - 224, { size: 9.5, color: BLUE }, R - M);
  }
  write(page, "حصة المادة: إلا التلميذ واخد باك، الفلوس ديالو كتتقسم على المواد على حساب الثمن ديال كل وحدة.", R, H - 240, { size: 9.5, color: SOFT }, R - M);
  y = H - 268;
  tableHead();

  /** Photo ronde de l'élève, ou un petit dessin s'il n'en a pas. */
  const RADIUS = 14;
  const face = async (id: string, cx: number, cy: number) => {
    const bytes = photos?.get(id);
    const image = bytes ? await pdf.embedJpg(bytes).catch(() => null) : null;
    const k = RADIUS * 0.5523;
    page.pushOperators(
      pushGraphicsState(), moveTo(cx + RADIUS, cy),
      appendBezierCurve(cx + RADIUS, cy + k, cx + k, cy + RADIUS, cx, cy + RADIUS), appendBezierCurve(cx - k, cy + RADIUS, cx - RADIUS, cy + k, cx - RADIUS, cy),
      appendBezierCurve(cx - RADIUS, cy - k, cx - k, cy - RADIUS, cx, cy - RADIUS), appendBezierCurve(cx + k, cy - RADIUS, cx + RADIUS, cy - k, cx + RADIUS, cy),
      closePath(), clip(), endPath(),
    );
    if (image) page.drawImage(image, { x: cx - RADIUS, y: cy - RADIUS, width: RADIUS * 2, height: RADIUS * 2 });
    else {
      page.drawCircle({ x: cx, y: cy, size: RADIUS, color: LINE });
      page.drawCircle({ x: cx, y: cy + 3, size: 4.6, color: WHITE });
      page.drawCircle({ x: cx, y: cy - 12, size: 9, color: WHITE });
    }
    page.pushOperators(popGraphicsState());
  };

  const ROW = 34;
  for (const [index, row] of rows.entries()) {
    const note = NOTES[row.status];
    if (y + 16 - ROW < 40) newPage();
    // « y » est le haut de la ligne plus 16 : le texte se place au milieu, à côté de la photo.
    const middle = y + 16 - ROW / 2, text = middle - 3;
    if (index % 2) page.drawRectangle({ x: M, y: y + 16 - ROW, width: R - M, height: ROW, color: MIST });
    await face(row.studentId, starts[1] - 6 - RADIUS, middle);
    const subjects = row.subjects.length >= 3 ? `باك ديال ${row.subjects.length} مواد` : row.subjects.map((code) => SUBJECTS[code] ?? code).join(" + ");
    const cells = [
      String(index + 1), row.name, row.levels.map((code) => levelLabel(code)).join(" + "), subjects,
      amount(row.paid), amount(row.counted), ...(owner ? [] : [amount(row.salary)]),
    ];
    const beside = RADIUS * 2 + 7;
    cells.forEach((cell, column) =>
      write(page, cell, starts[column] - 6 - (column === 1 ? beside : 0), column === 1 && note ? text + 5 : text, { strong: column === 1 || column === 5, color: column === 0 ? SOFT : NIGHT, size: column === 0 ? 7.5 : 9 }, columns[column].width - 8 - (column === 1 ? beside : 0)));
    if (note) write(page, note, starts[1] - 6 - beside, text - 6, { size: 7.5, color: row.status === "early" || row.status === "other" ? SOFT : RED });
    y -= ROW;
  }
  if (rows.length === 0) { write(page, "ما كاين حتى تلميذ هاد الشهر.", R - 6, y, { color: SOFT }); y -= 20; }

  if (y - 24 < 40) newPage(false);
  page.drawRectangle({ x: M, y: y - 12, width: R - M, height: 28, color: GOLD });
  write(page, "المجموع", R - 6, y - 2, { strong: true, size: 11 });
  const total = (pick: (row: SheetRow) => number) => amount(rows.reduce((sum, row) => sum + pick(row), 0));
  [total((row) => row.paid), total((row) => row.counted), ...(owner ? [] : [total((row) => row.salary)])]
    .forEach((value, index) => write(page, value, starts[index + 4] - 6, y - 2, { strong: true, size: 10 }));

  const pages = pdf.getPages();
  pages.forEach((item, index) => write(item, `صفحة ${index + 1} من ${pages.length}`, R, 26, { size: 8, color: SOFT }));
  return pdf.save();
}
