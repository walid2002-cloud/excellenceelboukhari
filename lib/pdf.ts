import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFDocument,
  rgb,
  pushGraphicsState,
  popGraphicsState,
  rectangle,
  clip,
  endPath,
  type PDFFont,
  type PDFPage,
  type PDFImage,
} from "pdf-lib";
import { formatMonth, formatDay } from "@/lib/dates";
import { formatDh, methodLabel, statusLabel } from "@/lib/format";
import type { InstallmentStatus } from "@/lib/domain/billing";

const BLUE = rgb(82 / 255, 78 / 255, 253 / 255);
const NIGHT = rgb(27 / 255, 23 / 255, 100 / 255);
const ROSE = rgb(252 / 255, 58 / 255, 114 / 255);
const GOLD = rgb(253 / 255, 185 / 255, 68 / 255);
const LAVENDER = rgb(239 / 255, 238 / 255, 1);
const WHITE = rgb(1, 1, 1);
const MUTED = rgb(92 / 255, 88 / 255, 138 / 255);

type Column = { title: string; width: number; align?: "left" | "right" };

function asset(relative: string): Buffer {
  const roots = [process.cwd(), path.resolve(process.cwd(), ".."), "/var/task"];
  const found = roots.map((root) => path.join(root, relative)).find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`Fichier manquant pour le PDF : ${relative}`);
  return readFileSync(found);
}

async function document() {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle("Excellence Elboukhari");
  pdf.setAuthor("Excellence Elboukhari");
  const regular = await pdf.embedFont(asset("assets/fonts/Poppins-Regular.ttf"));
  const medium = await pdf.embedFont(asset("assets/fonts/Poppins-Medium.ttf"));
  const semibold = await pdf.embedFont(asset("assets/fonts/Poppins-SemiBold.ttf"));
  const logo = await pdf.embedPng(asset("public/brand/logo.png"));
  return { pdf, regular, medium, semibold, logo };
}

function glyphSafe(font: PDFFont, value: string) {
  let out = "";
  for (const char of value.normalize("NFC")) {
    try {
      font.encodeText(char);
      out += char;
    } catch {
      out += " ";
    }
  }
  return out;
}

/** Tronque le texte pour qu'il tienne dans la largeur de colonne. */
function fitText(font: PDFFont, value: string, size: number, maxWidth: number) {
  const safe = glyphSafe(font, value);
  if (!safe) return "";
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;
  let out = safe;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}…`, size) > maxWidth) {
    out = out.slice(0, -1).trimEnd();
  }
  return out.length ? `${out}…` : "…";
}

/** Découpe sur largeur (et respect des \\n explicites). */
function wrapText(font: PDFFont, value: string, size: number, maxWidth: number, maxLines = 2) {
  const safe = glyphSafe(font, value);
  if (!safe) return [""];

  const paragraphs = safe.split(/\n/).map((part) => part.trim()).filter(Boolean);
  const lines: string[] = [];

  for (const paragraph of paragraphs.length ? paragraphs : [""]) {
    if (font.widthOfTextAtSize(paragraph, size) <= maxWidth) {
      lines.push(paragraph);
      if (lines.length >= maxLines) return lines.slice(0, maxLines);
      continue;
    }

    const words = paragraph.split(/\s+/).filter(Boolean);
    let current = "";
    for (let i = 0; i < words.length; i += 1) {
      const word = words[i];
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(" ");
        lines.push(fitText(font, rest, size, maxWidth));
        return lines.slice(0, maxLines);
      }
    }
    if (current) lines.push(fitText(font, current, size, maxWidth));
    if (lines.length >= maxLines) return lines.slice(0, maxLines);
  }

  return lines.length ? lines.slice(0, maxLines) : [fitText(font, safe.replace(/\n/g, " "), size, maxWidth)];
}

function drawHeader(
  page: PDFPage,
  logo: PDFImage,
  semibold: PDFFont,
  regular: PDFFont,
  title: string,
  period: string,
) {
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0, y: height - 108, width, height: 108, color: BLUE });
  const logoHeight = 76;
  const scale = logoHeight / logo.height;
  page.drawImage(logo, {
    x: 36,
    y: height - 96,
    width: logo.width * scale,
    height: logoHeight,
  });
  page.drawText(glyphSafe(semibold, title), { x: 250, y: height - 58, size: 16, font: semibold, color: WHITE });
  page.drawText(glyphSafe(regular, period), { x: 250, y: height - 80, size: 11, font: regular, color: LAVENDER });
  return height - 132;
}

function drawFooter(page: PDFPage, regular: PDFFont, whatsapp: string) {
  const { width } = page.getSize();
  page.drawRectangle({ x: 0, y: 0, width, height: 36, color: ROSE });
  const text = `Excellence Elboukhari — Les meilleurs profs, au même endroit.  WhatsApp ${whatsapp}`;
  page.drawText(glyphSafe(regular, text), { x: 36, y: 13, size: 8, font: regular, color: WHITE });
}

function newPage(
  pdf: PDFDocument,
  logo: PDFImage,
  semibold: PDFFont,
  regular: PDFFont,
  title: string,
  period: string,
  whatsapp: string,
) {
  const page = pdf.addPage([595.28, 841.89]);
  const cursor = drawHeader(page, logo, semibold, regular, title, period);
  drawFooter(page, regular, whatsapp);
  return { page, cursor };
}

function drawTable(
  pdf: PDFDocument,
  state: { page: PDFPage; cursor: number },
  assets: { logo: PDFImage; semibold: PDFFont; medium: PDFFont; regular: PDFFont },
  meta: { title: string; period: string; whatsapp: string },
  columns: Column[],
  rows: string[][],
) {
  const tableX = 32;
  const tableWidth = 531;
  const contentX = 40;
  const cellPad = 8;
  const fontSize = 8.5;
  const lineGap = 10;

  const drawHead = (page: PDFPage, y: number) => {
    page.drawRectangle({ x: tableX, y: y - 6, width: tableWidth, height: 22, color: LAVENDER });
    let x = contentX;
    columns.forEach((column) => {
      const title = fitText(assets.medium, column.title, 8, column.width - cellPad);
      page.drawText(title, { x, y, size: 8, font: assets.medium, color: NIGHT });
      x += column.width;
    });
    return y - 20;
  };

  state.cursor = drawHead(state.page, state.cursor);
  rows.forEach((row) => {
    const wrapped = row.map((cell, index) => {
      const column = columns[index];
      const maxWidth = Math.max(20, column.width - cellPad);
      const allowWrap = column.title === "Formule" || column.title === "Élève" || column.title === "Professeur";
      return allowWrap
        ? wrapText(assets.regular, cell, fontSize, maxWidth, 3)
        : [fitText(assets.regular, cell, fontSize, maxWidth)];
    });
    const linesUsed = Math.max(1, ...wrapped.map((lines) => lines.length));
    const rowHeight = 6 + linesUsed * lineGap;

    if (state.cursor - rowHeight < 64) {
      const next = newPage(pdf, assets.logo, assets.semibold, assets.regular, meta.title, meta.period, meta.whatsapp);
      state.page = next.page;
      state.cursor = drawHead(next.page, next.cursor);
    }

    let x = contentX;
    const topY = state.cursor;
    const bottomY = topY - rowHeight + 4;
    wrapped.forEach((lines, index) => {
      const column = columns[index];
      // Clip strict : le texte ne peut jamais déborder sur la colonne suivante.
      state.page.pushOperators(
        pushGraphicsState(),
        rectangle(x - 1, bottomY, column.width - 2, rowHeight + 2),
        clip(),
        endPath(),
      );
      lines.forEach((line, lineIndex) => {
        const width = assets.regular.widthOfTextAtSize(line, fontSize);
        const drawX = column.align === "right" ? x + column.width - width - cellPad : x;
        state.page.drawText(line, {
          x: drawX,
          y: topY - lineIndex * lineGap,
          size: fontSize,
          font: assets.regular,
          color: NIGHT,
        });
      });
      state.page.pushOperators(popGraphicsState());
      x += column.width;
    });
    state.cursor -= rowHeight;
  });
  return state.cursor;
}

function drawTotal(page: PDFPage, y: number, semibold: PDFFont, label: string, value: string) {
  page.drawRectangle({ x: 32, y: y - 10, width: 531, height: 28, color: LAVENDER });
  page.drawText(glyphSafe(semibold, label), { x: 40, y: y, size: 10, font: semibold, color: NIGHT });
  const safe = glyphSafe(semibold, value);
  const valueWidth = semibold.widthOfTextAtSize(safe, 12);
  page.drawText(safe, { x: 547 - valueWidth, y: y, size: 12, font: semibold, color: BLUE });
}

export async function receiptPdf(input: {
  receipt: string;
  amount: number;
  paidOn: string;
  method: string;
  voided: boolean;
  student: string;
  level: string;
  planName: string;
  periodMonth: string;
  due: number;
  remaining: number;
  status: InstallmentStatus;
  cashier: string;
  whatsapp: string;
  notes: string | null;
}) {
  const { pdf, regular, medium, semibold, logo } = await document();
  const page = pdf.addPage([595.28, 841.89]);
  let y = drawHeader(page, logo, semibold, regular, input.voided ? "Reçu annulé" : "Reçu d'encaissement", input.receipt);
  drawFooter(page, regular, input.whatsapp);
  const rows: [string, string][] = [
    ["Élève", input.student],
    ["Niveau", input.level],
    ["Formule", input.planName],
    ["Période", formatMonth(input.periodMonth)],
    ["Date d'encaissement", formatDay(input.paidOn)],
    ["Mode", methodLabel(input.method)],
    ["Montant encaissé", formatDh(input.amount)],
    ["Échéance", formatDh(input.due)],
    ["Reste à payer", formatDh(input.remaining)],
    ["Situation", statusLabel(input.status)],
    ["Encaissé par", input.cashier],
  ];
  if (input.notes) rows.push(["Note", input.notes]);
  rows.forEach(([label, value]) => {
    page.drawText(glyphSafe(medium, label), { x: 40, y, size: 10, font: medium, color: MUTED });
    page.drawText(glyphSafe(semibold, value), { x: 220, y, size: 11, font: semibold, color: NIGHT });
    y -= 26;
  });
  if (input.voided) {
    page.drawText("ANNULÉ", { x: 220, y: 180, size: 42, font: semibold, color: ROSE });
  }
  page.drawRectangle({ x: 36, y: 70, width: 8, height: 8, color: GOLD });
  page.drawText("Conservez ce reçu. Il correspond à l'encaissement enregistré.", {
    x: 52,
    y: 70,
    size: 9,
    font: regular,
    color: MUTED,
  });
  return pdf.save();
}

export type StudentRosterPdfRow = {
  name: string;
  phone?: string | null;
  subjects: string;
  paid: string;
  status?: string;
  photo?: { bytes: Uint8Array; kind: "png" | "jpg" } | null;
};

export async function tablePdf(input: {
  title: string;
  period: string;
  whatsapp: string;
  columns: Column[];
  rows?: string[][];
  sections?: { heading: string; rows: string[][] }[];
  totalLabel: string;
  totalValue: string;
}) {
  const { pdf, regular, medium, semibold, logo } = await document();
  const first = newPage(pdf, logo, semibold, regular, input.title, input.period, input.whatsapp);
  const state = { page: first.page, cursor: first.cursor };
  const assets = { logo, semibold, medium, regular };
  const meta = { title: input.title, period: input.period, whatsapp: input.whatsapp };

  if (input.sections?.length) {
    for (const section of input.sections) {
      if (state.cursor < 100) {
        const next = newPage(pdf, logo, semibold, regular, input.title, input.period, input.whatsapp);
        state.page = next.page;
        state.cursor = next.cursor;
      }
      state.page.drawText(glyphSafe(semibold, section.heading), {
        x: 40,
        y: state.cursor,
        size: 11,
        font: semibold,
        color: BLUE,
      });
      state.cursor -= 18;
      if (section.rows.length === 0) {
        state.page.drawText(glyphSafe(regular, "Aucun élève pour cette matière."), {
          x: 40,
          y: state.cursor,
          size: 9,
          font: regular,
          color: MUTED,
        });
        state.cursor -= 22;
        continue;
      }
      state.cursor = drawTable(pdf, state, assets, meta, input.columns, section.rows);
      state.cursor -= 10;
    }
  } else {
    drawTable(pdf, state, assets, meta, input.columns, input.rows ?? []);
  }

  if (state.cursor < 80) {
    const next = newPage(pdf, logo, semibold, regular, input.title, input.period, input.whatsapp);
    state.page = next.page;
    state.cursor = next.cursor;
  }
  drawTotal(state.page, state.cursor - 8, semibold, input.totalLabel, input.totalValue);
  return pdf.save();
}

/** PDF classe / professeur : photo, nom, matières, montant, statut. */
export async function studentRosterPdf(input: {
  title: string;
  period: string;
  whatsapp: string;
  rows?: StudentRosterPdfRow[];
  sections?: { heading: string; rows: StudentRosterPdfRow[] }[];
  totalLabel: string;
  totalValue: string;
}) {
  const { pdf, regular, medium, semibold, logo } = await document();
  const first = newPage(pdf, logo, semibold, regular, input.title, input.period, input.whatsapp);
  const state = { page: first.page, cursor: first.cursor };
  const photoSize = 34;
  const col = {
    photo: 36,
    name: 84,
    subjects: 230,
    paid: 430,
    status: 510,
  } as const;
  const nameWidth = col.subjects - col.name - 8;
  const subjectsWidth = col.paid - col.subjects - 8;
  const paidWidth = col.status - col.paid - 8;
  const statusWidth = 52;
  const lineGap = 10;
  const fontSize = 8.5;

  const ensureSpace = (needed: number) => {
    if (state.cursor - needed >= 64) return;
    const next = newPage(pdf, logo, semibold, regular, input.title, input.period, input.whatsapp);
    state.page = next.page;
    state.cursor = next.cursor;
  };

  const drawPhotoFallback = (photoY: number, name: string) => {
    state.page.drawRectangle({
      x: col.photo,
      y: photoY,
      width: photoSize,
      height: photoSize,
      color: LAVENDER,
    });
    const parts = name.trim().split(/\s+/).filter(Boolean);
    const initials = glyphSafe(
      semibold,
      `${parts[0]?.charAt(0) ?? "?"}${parts.length > 1 ? parts[parts.length - 1].charAt(0) : ""}`.toUpperCase(),
    );
    const iw = semibold.widthOfTextAtSize(initials, 11);
    state.page.drawText(initials, {
      x: col.photo + (photoSize - iw) / 2,
      y: photoY + 12,
      size: 11,
      font: semibold,
      color: BLUE,
    });
  };

  const drawHead = () => {
    const headH = 24;
    const headSize = 8;
    ensureSpace(headH + 8);
    const barBottom = state.cursor - headH;
    const textY = barBottom + (headH - headSize) / 2;
    state.page.drawRectangle({ x: 32, y: barBottom, width: 531, height: headH, color: LAVENDER });
    state.page.drawText("Élève", { x: col.name, y: textY, size: headSize, font: medium, color: NIGHT });
    state.page.drawText("Matières", { x: col.subjects, y: textY, size: headSize, font: medium, color: NIGHT });
    state.page.drawText("Encaissé", { x: col.paid, y: textY, size: headSize, font: medium, color: NIGHT });
    state.page.drawText("Statut", { x: col.status, y: textY, size: headSize, font: medium, color: NIGHT });
    state.cursor = barBottom - 8;
  };

  const drawRows = async (rows: StudentRosterPdfRow[]) => {
    drawHead();
    for (const row of rows) {
      const subjectLines = wrapText(regular, row.subjects || "—", fontSize, subjectsWidth, 3);
      const nameLines = wrapText(regular, row.name, fontSize, nameWidth, 2);
      const phone = row.phone?.trim() ? fitText(regular, row.phone, 7.5, nameWidth) : "";
      const textLines = Math.max(nameLines.length + (phone ? 1 : 0), subjectLines.length, 1);
      const rowHeight = Math.max(photoSize + 10, 8 + textLines * lineGap);

      ensureSpace(rowHeight + 4);
      const topY = state.cursor;
      const photoY = topY - photoSize + 4;

      if (row.photo?.bytes?.length) {
        try {
          const image =
            row.photo.kind === "png"
              ? await pdf.embedPng(row.photo.bytes)
              : await pdf.embedJpg(row.photo.bytes);
          state.page.drawImage(image, { x: col.photo, y: photoY, width: photoSize, height: photoSize });
        } catch {
          drawPhotoFallback(photoY, row.name);
        }
      } else {
        drawPhotoFallback(photoY, row.name);
      }

      nameLines.forEach((line, index) => {
        state.page.drawText(line, {
          x: col.name,
          y: topY - index * lineGap,
          size: fontSize,
          font: regular,
          color: NIGHT,
        });
      });
      if (phone) {
        state.page.drawText(phone, {
          x: col.name,
          y: topY - nameLines.length * lineGap,
          size: 7.5,
          font: regular,
          color: MUTED,
        });
      }

      subjectLines.forEach((line, index) => {
        state.page.drawText(line, {
          x: col.subjects,
          y: topY - index * lineGap,
          size: fontSize,
          font: regular,
          color: NIGHT,
        });
      });

      const paid = fitText(regular, row.paid, fontSize, paidWidth);
      const paidW = regular.widthOfTextAtSize(paid, fontSize);
      state.page.drawText(paid, {
        x: col.paid + paidWidth - paidW,
        y: topY,
        size: fontSize,
        font: semibold,
        color: NIGHT,
      });

      if (row.status) {
        const status = fitText(regular, row.status, fontSize, statusWidth);
        const statusColor =
          row.status === "Payé" || row.status === "مدفوع" ? rgb(15 / 255, 122 / 255, 98 / 255)
          : row.status === "En retard" || row.status === "متأخر" ? ROSE
          : MUTED;
        state.page.drawText(status, {
          x: col.status,
          y: topY,
          size: fontSize,
          font: medium,
          color: statusColor,
        });
      }

      state.cursor -= rowHeight;
    }
  };

  if (input.sections?.length) {
    for (const section of input.sections) {
      ensureSpace(48);
      state.page.drawText(glyphSafe(semibold, section.heading), {
        x: 40,
        y: state.cursor,
        size: 12,
        font: semibold,
        color: BLUE,
      });
      state.cursor -= 18;
      if (section.rows.length === 0) {
        state.page.drawText(glyphSafe(regular, "Aucun élève pour cette matière."), {
          x: 40,
          y: state.cursor,
          size: 9,
          font: regular,
          color: MUTED,
        });
        state.cursor -= 20;
        continue;
      }
      await drawRows(section.rows);
      state.cursor -= 10;
    }
  } else {
    await drawRows(input.rows ?? []);
  }

  ensureSpace(36);
  drawTotal(state.page, state.cursor - 8, semibold, input.totalLabel, input.totalValue);
  return pdf.save();
}

export function pdfResponse(bytes: Uint8Array, filename: string) {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
