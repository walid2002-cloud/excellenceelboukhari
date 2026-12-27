import { PDFDocument, type PDFPage } from "pdf-lib";
import { BLUE, GOLD, GREEN, LINE, MIST, NIGHT, RED, SOFT, WHITE, amount, darijaPen, hex } from "@/lib/darija-pen";
import { formatMonth } from "@/lib/dates";
import type { ShareLine } from "@/lib/domain/billing";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import { levelLabel } from "@/lib/format";

type Student = { id: string; name: string; share: number; paid: boolean; missingRule: boolean };
export type TeacherPdfSection = { label: string; students: Student[] };

/** Élèves du prof, une partie par niveau et matière ; la somme des parts donne exactement son salaire. */
export function teacherPdfSections(lines: ShareLine[]): TeacherPdfSection[] {
  const sections = new Map<string, Map<string, Student>>();
  for (const line of lines) {
    const label = `${levelLabel(line.levelCode)} · ${SUBJECT_NAMES[line.subjectCode] ?? line.subjectName}`;
    const students = sections.get(label) ?? new Map<string, Student>();
    sections.set(label, students);
    const paid = line.studentPaid ?? (line.amountDue > 0 && line.amountPaid >= line.amountDue);
    const known = students.get(line.studentId);
    students.set(line.studentId, {
      id: line.studentId, name: line.studentName, share: (known?.share ?? 0) + line.payable,
      paid: paid && (known?.paid ?? true), missingRule: line.missingRule || (known?.missingRule ?? false),
    });
  }
  return [...sections].map(([label, students]) => ({
    label,
    students: [...students.values()].sort((a, b) => Number(b.paid) - Number(a.paid) || a.name.localeCompare(b.name, "fr")),
  })).sort((a, b) => b.students.length - a.students.length || a.label.localeCompare(b.label));
}

/**
 * Le PDF que l'admin envoie au prof : ses élèves en photo et son salaire.
 * Il sort du centre : ni prix payés, ni part du centre, ni numéros de téléphone.
 */
export async function teacherPdf(input: {
  name: string;
  month: string;
  lines: ShareLine[];
  /** Déjà donné ce mois-ci ; absent quand le PDF ne montre qu'un groupe. */
  given?: number;
  photos?: Map<string, Uint8Array>;
}): Promise<Uint8Array> {
  const { name, month, lines, given, photos } = input;
  const sections = teacherPdfSections(lines);
  const salary = lines.reduce((sum, line) => sum + line.payable, 0);
  const everyone = new Set(lines.map((line) => line.studentId));
  const waiting = new Set(sections.flatMap((section) => section.students.filter((student) => !student.paid).map((student) => student.id)));

  const pdf = await PDFDocument.create();
  pdf.setTitle(`${name} - ${month.slice(0, 7)}`);
  const { write, widthOf, face, logo } = await darijaPen(pdf);
  const W = 595, H = 842, M = 32, R = W - M, BOTTOM = 44;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = 0;

  page.drawRectangle({ x: 0, y: H - 104, width: W, height: 104, color: NIGHT });
  const scale = logo.scaleToFit(100, 78);
  page.drawImage(logo, { x: M, y: H - 91, width: scale.width, height: scale.height });
  write(page, `الأستاذ: ${name}`, R, H - 48, { size: 18, strong: true, color: WHITE }, 400);
  write(page, formatMonth(month), R, H - 74, { size: 12, color: LINE }, 400);

  const rest = Math.max(0, salary - (given ?? 0));
  const boxes = [
    { label: "التلامذ ديالك", value: String(everyone.size), fill: "e6efff", color: BLUE },
    { label: "الخلصة ديالك", value: `${amount(salary)} درهم`, fill: "e3f6ee", color: GREEN },
    ...(given ? [
      { label: "خديتي", value: `${amount(given)} درهم`, fill: "f6f5ff", color: NIGHT },
      { label: "باقي ليك", value: `${amount(rest)} درهم`, fill: "ffe3ad", color: NIGHT },
    ] : []),
  ];
  const gap = 10, boxWidth = (R - M - gap * (boxes.length - 1)) / boxes.length;
  boxes.forEach((box, index) => {
    const right = R - index * (boxWidth + gap);
    page.drawRectangle({ x: right - boxWidth, y: H - 184, width: boxWidth, height: 64, color: hex(box.fill) });
    write(page, box.label, right - 12, H - 142, { size: 11, color: box.color }, boxWidth - 20);
    write(page, box.value, right - 12, H - 170, { size: boxes.length > 2 ? 16 : 20, strong: true, color: box.color }, boxWidth - 20);
  });
  y = H - 204;
  if (waiting.size > 0) {
    write(page, `${studentsInDarija(waiting.size)} مازال ما خلصوش. ملي يخلصو، الحصة ديالهم كتزاد ليك.`, R, y - 6, { size: 10.5, color: RED }, R - M);
    y -= 24;
  }

  const COLUMNS = 3, SPACE = 8, CARD = 62, RADIUS = 23;
  const width = (R - M - SPACE * (COLUMNS - 1)) / COLUMNS;
  const heading = (section: TeacherPdfSection, next = false) => {
    page.drawRectangle({ x: M, y: y - 28, width: R - M, height: 28, color: NIGHT });
    page.drawRectangle({ x: R - 5, y: y - 28, width: 5, height: 28, color: GOLD });
    write(page, `${section.label}${next ? " (تابع)" : ""}`, R - 16, y - 18, { size: 12, strong: true, color: WHITE }, 300);
    const total = section.students.reduce((sum, student) => sum + student.share, 0);
    write(page, `${studentsInDarija(section.students.length)} · ${amount(total)} درهم`, M + 170, y - 18, { size: 10.5, color: WHITE }, 160);
    y -= 28 + SPACE;
  };

  for (const section of sections) {
    if (y - 28 - SPACE - CARD < BOTTOM) { page = pdf.addPage([W, H]); y = H - 36; }
    heading(section);
    for (const [index, student] of section.students.entries()) {
      const column = index % COLUMNS;
      if (column === 0 && index > 0) y -= CARD + SPACE;
      if (column === 0 && y - CARD < BOTTOM) { page = pdf.addPage([W, H]); y = H - 36; heading(section, true); }
      const right = R - column * (width + SPACE), middle = y - CARD / 2;
      page.drawRectangle({ x: right - width, y: y - CARD, width, height: CARD, color: student.paid ? MIST : hex("fff1ee"), borderColor: student.paid ? LINE : hex("f3c9c0"), borderWidth: 0.8 });
      await face(page, photos?.get(student.id), right - 9 - RADIUS, middle, RADIUS);
      const text = right - 9 - RADIUS * 2 - 9, room = text - (right - width) - 6;
      // Un nom long passe sur deux lignes au lieu d'être coupé.
      const nameStyle = { size: 9.5, strong: true }, words = student.name.trim().split(/\s+/);
      let fits = words.length;
      while (fits > 1 && widthOf(words.slice(0, fits).join(" "), nameStyle) > room) fits--;
      const second = words.slice(fits).join(" ");
      write(page, words.slice(0, fits).join(" "), text, middle + (second ? 14 : 6), nameStyle, room);
      if (second) write(page, second, text, middle + 1, nameStyle, room);
      if (student.missingRule) write(page, "الحصة مازال ما تكتبات", text, middle - (second ? 17 : 13), { size: 9, color: SOFT }, room);
      else if (student.paid) write(page, `${amount(student.share)} درهم`, text, middle - (second ? 17 : 13), { size: 11, strong: true, color: GREEN }, room);
      else write(page, "مازال ما خلّصش", text, middle - (second ? 17 : 13), { size: 9.5, color: RED }, room);
    }
    y -= CARD + 20;
  }
  if (sections.length === 0) write(page, "ما كاين حتى تلميذ هاد الشهر.", R, y - 16, { size: 13, color: SOFT });

  const pages = pdf.getPages();
  pages.forEach((item, index) => write(item, `صفحة ${index + 1} من ${pages.length}`, R, 24, { size: 8, color: SOFT }));
  return pdf.save();
}
