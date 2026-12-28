import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import { PDFDocument, type PDFPage } from "pdf-lib";
import { formatDay, formatMonth } from "@/lib/dates";
import { gainForOwner, studentsInDarija, type SimpleTeacher } from "@/lib/domain/simple-overview";
import type { SheetRow } from "@/lib/domain/teacher-sheet";
import { levelLabel } from "@/lib/format";
import { BLUE, GOLD, GREEN, LINE, MIST, NIGHT, SOFT, WHITE, amount, darijaPen, hex } from "@/lib/darija-pen";

const NOTES: Partial<Record<SheetRow["status"], string>> = {
  early: "خلّص قبل هاد الشهر",
  other: "خلاص ديال شهر آخر",
};

export async function teacherSheetPdf(input: { teacher: SimpleTeacher; rows: SheetRow[]; today: string; photos?: Map<string, Uint8Array> }): Promise<Uint8Array> {
  const { teacher, today, photos } = input;
  // Seulement ceux qui ont payé : les autres restent dans « ما خلصوش » et « ما بقاوش معانا ».
  const rows = input.rows.filter((row) => row.status !== "unpaid" && row.status !== "partial");
  const month = `${today.slice(0, 7)}-01`;
  // Leur argent est dans « شحال دخّل », sans leur nom : une petite ligne explique la différence.
  const unfinished = input.rows.reduce((sum, row) => sum + (row.status === "partial" ? row.counted : 0), 0);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${teacher.name} - ${today.slice(0, 7)}`);
  const { write, face, logo } = await darijaPen(pdf);

  const W = 595, H = 842, M = 32, R = W - M;
  const owner = teacher.isOwner;
  const columns = [
    { title: "", width: 22 },
    { title: "التلميذ", width: owner ? 194 : 170 },
    { title: "المستوى", width: owner ? 80 : 68 },
    { title: "شنو كيقرا", width: owner ? 97 : 82 },
    { title: "شحال خلّص", width: owner ? 70 : 67 },
    { title: owner ? "ديالك" : "حصة المادة", width: owner ? 68 : 68 },
    ...(owner ? [] : [{ title: "خلصتو", width: 54 }]),
  ];
  const starts = columns.map((_, index) => R - columns.slice(0, index).reduce((sum, column) => sum + column.width, 0));

  /** Payé, entré grâce au prof, sa part. */
  const numbers = (row: SheetRow) => [row.paid, row.counted, ...(owner ? [] : [row.salary])];
  const signed = (value: number) => `${value < 0 ? "-" : ""}${amount(Math.abs(value))}`;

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
        { label: "شحال دخّل لـ Centre", value: teacher.revenue, fill: "e3f6ee", color: GREEN },
        { label: "الخلصة ديالو", value: teacher.salary, fill: "e6efff", color: BLUE },
        { label: "شحال بقا لـ Centre", value: gainForOwner(teacher), fill: "ffe3ad", color: NIGHT },
      ];
  const gap = 10, boxWidth = (R - M - gap * (boxes.length - 1)) / boxes.length;
  boxes.forEach((box, index) => {
    const right = R - index * (boxWidth + gap);
    page.drawRectangle({ x: right - boxWidth, y: H - 180, width: boxWidth, height: 60, color: hex(box.fill) });
    write(page, box.label, right - 12, H - 140, { size: 10.5, color: box.color }, boxWidth - 20);
    write(page, `${box.value < 0 ? "-" : ""}${amount(Math.abs(box.value))} درهم`, right - 12, H - 166, { size: 17, strong: true, color: box.color }, boxWidth - 20);
  });
  write(page, `اللي خلصو: ${studentsInDarija(teacher.paidStudents)}`, R, H - 206, { size: 11, strong: true });
  if (!owner && teacher.salaryParts?.length) {
    const sum = teacher.salaryParts.map((part) => `${levelLabel(part.levelCode)} (${part.count} تلميذ × ${part.rate} درهم)`).join(" + ");
    write(page, `الخلصة: ${sum} = ${amount(teacher.salary)} درهم`, R, H - 224, { size: 9.5, color: BLUE }, R - M);
  }
  write(page, `حصة المادة: إلا التلميذ واخد باك، الفلوس ديالو كتتقسم على المواد على حساب الثمن ديال كل وحدة.${unfinished > 0 ? ` (+ ${amount(unfinished)} درهم من اللي مازال ما كملوش الخلاص)` : ""}`, R, H - 240, { size: 9.5, color: SOFT }, R - M);
  y = H - 268;
  tableHead();

  const RADIUS = 14;
  const ROW = 34;
  for (const [index, row] of rows.entries()) {
    const note = NOTES[row.status];
    if (y + 16 - ROW < 40) newPage();
    // « y » est le haut de la ligne plus 16 : le texte se place au milieu, à côté de la photo.
    const middle = y + 16 - ROW / 2, text = middle - 3;
    if (index % 2) page.drawRectangle({ x: M, y: y + 16 - ROW, width: R - M, height: ROW, color: MIST });
    await face(page, photos?.get(row.studentId), starts[1] - 6 - RADIUS, middle, RADIUS);
    const subjects = row.subjects.length >= 3 ? `باك ديال ${row.subjects.length} مواد` : row.subjects.map((code) => SUBJECT_NAMES[code] ?? code).join(" + ");
    const cells = [
      String(index + 1), row.name, row.levels.map((code) => levelLabel(code)).join(" + "), subjects,
      ...numbers(row).map(signed),
    ];
    const beside = RADIUS * 2 + 7;
    cells.forEach((cell, column) =>
      write(page, cell, starts[column] - 6 - (column === 1 ? beside : 0), column === 1 && note ? text + 5 : text, { strong: column === 1 || column === columns.length - 1, color: column === 0 ? SOFT : NIGHT, size: column === 0 ? 7.5 : 9 }, columns[column].width - 8 - (column === 1 ? beside : 0)));
    if (note) write(page, note, starts[1] - 6 - beside, text - 6, { size: 7.5, color: SOFT });
    y -= ROW;
  }
  if (rows.length === 0) { write(page, "حتى تلميذ ما خلّص هاد الشهر.", R - 6, y, { color: SOFT }); y -= 20; }

  if (y - 24 < 40) newPage(false);
  page.drawRectangle({ x: M, y: y - 12, width: R - M, height: 28, color: GOLD });
  write(page, "المجموع", R - 6, y - 2, { strong: true, size: 11 });
  rows.map(numbers).reduce((sum, row) => sum.map((value, index) => value + row[index]), columns.slice(4).map(() => 0)).map(signed)
    .forEach((value, index) => write(page, value, starts[index + 4] - 6, y - 2, { strong: true, size: 10 }));

  const pages = pdf.getPages();
  pages.forEach((item, index) => write(item, `صفحة ${index + 1} من ${pages.length}`, R, 26, { size: 8, color: SOFT }));
  return pdf.save();
}
