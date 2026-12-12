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

export type LevelRosterPdfRow = {
  code: string;
  name: string;
  phone?: string | null;
  subjects: string;
  monthly: number;
  paid: number;
  remaining: number;
  status: "paid" | "partial" | "pending" | "overdue" | "none";
};

const SUBJECT_SHORT: Record<string, string> = {
  "mathématiques": "Maths",
  "physique-chimie": "PC",
  "français": "Français",
  "svt": "SVT",
  "histoire-géographie": "Histoire-Géo",
  "éducation islamique": "Éd. islamique",
  "anglais": "Anglais",
  "arabe": "Arabe",
  "philosophie": "Philo",
};

function shortSubjects(value: string) {
  return value
    .split("·")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => SUBJECT_SHORT[part.toLowerCase()] ?? part)
    .join(" · ");
}

/** Rectangle aux coins arrondis (pdf-lib n'en propose pas). */
function roundedRect(page: PDFPage, x: number, y: number, w: number, h: number, r: number, color: ReturnType<typeof rgb>) {
  const path = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(path, { x, y: y + h, color, borderWidth: 0 });
}

const GREEN = rgb(15 / 255, 122 / 255, 98 / 255);
const GREEN_SOFT = rgb(229 / 255, 248 / 255, 242 / 255);
const ROSE_SOFT = rgb(1, 230 / 255, 238 / 255);
const AMBER = rgb(138 / 255, 91 / 255, 0);
const AMBER_SOFT = rgb(1, 244 / 255, 220 / 255);
const LINE = rgb(228 / 255, 225 / 255, 245 / 255);
const ZEBRA = rgb(250 / 255, 249 / 255, 1);

/** PDF d'un niveau : résumé en haut, puis un tableau clair (ID, élève, matières, mensuel, payé, reste, statut). */
export async function levelRosterPdf(input: {
  title: string;
  subtitle: string;
  whatsapp: string;
  levelColor: string;
  rows: LevelRosterPdfRow[];
}) {
  const { pdf, regular, medium, semibold, logo } = await document();
  const W = 595.28;
  const H = 841.89;
  const M = 32;
  const contentW = W - M * 2;
  const hex = input.levelColor.replace("#", "");
  const accent =
    hex.length === 6
      ? rgb(parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255)
      : BLUE;

  const cols = [
    { key: "n", title: "N°", w: 22, align: "right" as const },
    { key: "code", title: "ID", w: 62 },
    { key: "name", title: "Élève", w: 120 },
    { key: "subjects", title: "Matières", w: 124 },
    { key: "monthly", title: "Mensuel", w: 52, align: "right" as const },
    { key: "paid", title: "Payé", w: 52, align: "right" as const },
    { key: "remaining", title: "Reste", w: 46, align: "right" as const },
    { key: "status", title: "Statut", w: 53 },
  ];

  const header = (page: PDFPage, compact: boolean) => {
    const bandH = compact ? 56 : 84;
    page.drawRectangle({ x: 0, y: H - bandH, width: W, height: bandH, color: NIGHT });
    page.drawRectangle({ x: 0, y: H - bandH - 4, width: W, height: 4, color: accent });
    const logoH = compact ? 40 : 60;
    const scale = logoH / logo.height;
    page.drawImage(logo, { x: M, y: H - bandH + (bandH - logoH) / 2, width: logo.width * scale, height: logoH });
    const titleSize = compact ? 13 : 18;
    const title = glyphSafe(semibold, input.title);
    const tw = semibold.widthOfTextAtSize(title, titleSize);
    page.drawText(title, { x: W - M - tw, y: H - (compact ? 30 : 40), size: titleSize, font: semibold, color: WHITE });
    const sub = glyphSafe(regular, input.subtitle);
    const sw = regular.widthOfTextAtSize(sub, 9);
    page.drawText(sub, { x: W - M - sw, y: H - (compact ? 45 : 60), size: 9, font: regular, color: LAVENDER });
    return H - bandH - 4 - 22;
  };

  const drawCell = (page: PDFPage, text: string, x: number, w: number, y: number, font: PDFFont, size: number, color: ReturnType<typeof rgb>, align: "left" | "right" = "left") => {
    const safe = fitText(font, text, size, w - 8);
    const tw = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: align === "right" ? x + w - 6 - tw : x + 4, y, size, font, color });
  };

  const tableHead = (page: PDFPage, y: number) => {
    roundedRect(page, M, y - 8, contentW, 22, 5, LAVENDER);
    let x = M;
    cols.forEach((c) => {
      drawCell(page, c.title, x, c.w, y, medium, 8, NIGHT, c.align);
      x += c.w;
    });
    return y - 24;
  };

  let page = pdf.addPage([W, H]);
  let y = header(page, false);

  // Résumé
  const total = input.rows.length;
  const billed = input.rows.filter((r) => r.status !== "none");
  const paidCount = billed.filter((r) => r.status === "paid").length;
  const unpaidCount = billed.length - paidCount;
  const totalPaid = input.rows.reduce((sum, r) => sum + r.paid, 0);
  const totalRemaining = input.rows.reduce((sum, r) => sum + r.remaining, 0);
  const boxes: { label: string; value: string; color: ReturnType<typeof rgb>; bg: ReturnType<typeof rgb> }[] = [
    { label: "Élèves", value: String(total), color: NIGHT, bg: LAVENDER },
    { label: "Payés", value: `${paidCount} / ${billed.length}`, color: GREEN, bg: GREEN_SOFT },
    { label: "Encaissé", value: formatDh(totalPaid), color: NIGHT, bg: LAVENDER },
    {
      label: unpaidCount > 0 ? `Reste · ${unpaidCount} impayé${unpaidCount > 1 ? "s" : ""}` : "Reste",
      value: formatDh(totalRemaining),
      color: totalRemaining > 0 ? AMBER : GREEN,
      bg: totalRemaining > 0 ? AMBER_SOFT : GREEN_SOFT,
    },
  ];
  const gap = 8;
  const boxW = (contentW - gap * 3) / 4;
  const boxH = 48;
  boxes.forEach((box, i) => {
    const bx = M + i * (boxW + gap);
    roundedRect(page, bx, y - boxH + 12, boxW, boxH, 8, box.bg);
    page.drawText(fitText(regular, box.label, 8, boxW - 16), { x: bx + 10, y: y - 4, size: 8, font: regular, color: MUTED });
    page.drawText(fitText(semibold, box.value, 14, boxW - 16), { x: bx + 10, y: y - 24, size: 14, font: semibold, color: box.color });
  });
  y -= boxH + 14;

  // Barre de progression de l'argent encaissé
  const due = totalPaid + totalRemaining;
  const ratio = due > 0 ? Math.min(1, totalPaid / due) : 0;
  roundedRect(page, M, y, contentW, 6, 3, LAVENDER);
  if (ratio > 0) roundedRect(page, M, y, Math.max(6, contentW * ratio), 6, 3, accent);
  const pct = `${Math.round(ratio * 100)} % encaissé`;
  page.drawText(glyphSafe(medium, pct), { x: W - M - medium.widthOfTextAtSize(pct, 8), y: y - 12, size: 8, font: medium, color: MUTED });
  y -= 30;

  y = tableHead(page, y);
  const rowH = 30;
  input.rows.forEach((row, index) => {
    if (y - rowH < 56) {
      page = pdf.addPage([W, H]);
      y = tableHead(page, header(page, true));
    }
    const top = y + 12;
    if (row.status === "overdue" || row.status === "partial" || row.status === "pending") {
      page.drawRectangle({ x: M, y: top - rowH, width: contentW, height: rowH, color: rgb(1, 248 / 255, 250 / 255) });
    } else if (index % 2 === 1) {
      page.drawRectangle({ x: M, y: top - rowH, width: contentW, height: rowH, color: ZEBRA });
    }
    page.drawLine({ start: { x: M, y: top - rowH }, end: { x: M + contentW, y: top - rowH }, thickness: 0.5, color: LINE });

    const hasPhone = Boolean(row.phone?.trim());
    const nameY = hasPhone ? y + 2 : y - 3;
    let x = M;
    for (const c of cols) {
      switch (c.key) {
        case "n":
          drawCell(page, String(index + 1), x, c.w, y - 3, regular, 8, MUTED, "right");
          break;
        case "code": {
          const code = glyphSafe(medium, row.code);
          const cw = medium.widthOfTextAtSize(code, 7.5) + 10;
          roundedRect(page, x + 3, y - 7, cw, 14, 4, LAVENDER);
          page.drawText(code, { x: x + 8, y: y - 3, size: 7.5, font: medium, color: BLUE });
          break;
        }
        case "name":
          drawCell(page, row.name, x, c.w, nameY, semibold, 9, NIGHT);
          if (hasPhone) drawCell(page, row.phone!.trim(), x, c.w, y - 9, regular, 7.5, MUTED);
          break;
        case "subjects":
          drawCell(page, shortSubjects(row.subjects) || "—", x, c.w, y - 3, regular, 8, NIGHT);
          break;
        case "monthly":
          drawCell(page, row.monthly > 0 ? formatDh(row.monthly) : "—", x, c.w, y - 3, regular, 8, MUTED, "right");
          break;
        case "paid":
          drawCell(page, formatDh(row.paid), x, c.w, y - 3, semibold, 8.5, NIGHT, "right");
          break;
        case "remaining":
          drawCell(page, row.remaining > 0 ? formatDh(row.remaining) : "—", x, c.w, y - 3, semibold, 8.5, row.remaining > 0 ? AMBER : MUTED, "right");
          break;
        case "status": {
          const look =
            row.status === "paid" ? { t: "Payé", c: GREEN, bg: GREEN_SOFT }
            : row.status === "overdue" ? { t: "En retard", c: ROSE, bg: ROSE_SOFT }
            : row.status === "none" ? { t: "—", c: MUTED, bg: LAVENDER }
            : { t: "Impayé", c: AMBER, bg: AMBER_SOFT };
          const label = glyphSafe(medium, look.t);
          const lw = medium.widthOfTextAtSize(label, 7.5) + 12;
          roundedRect(page, x + 3, y - 8, lw, 15, 7.5, look.bg);
          page.drawText(label, { x: x + 9, y: y - 3, size: 7.5, font: medium, color: look.c });
          break;
        }
      }
      x += c.w;
    }
    y -= rowH;
  });

  // Total
  if (y < 90) {
    page = pdf.addPage([W, H]);
    y = header(page, true);
  }
  y -= 6;
  roundedRect(page, M, y - 12, contentW, 30, 6, NIGHT);
  page.drawText(glyphSafe(semibold, "Total encaissé"), { x: M + 12, y: y - 1, size: 10, font: semibold, color: WHITE });
  const totalText = glyphSafe(semibold, formatDh(totalPaid));
  const remainingText = glyphSafe(regular, totalRemaining > 0 ? `reste ${formatDh(totalRemaining)}` : "tout est encaissé");
  const tw = semibold.widthOfTextAtSize(totalText, 12);
  page.drawText(totalText, { x: W - M - 12 - tw, y: y - 2, size: 12, font: semibold, color: GOLD });
  const rw = regular.widthOfTextAtSize(remainingText, 8.5);
  page.drawText(remainingText, { x: W - M - 24 - tw - rw, y: y - 1, size: 8.5, font: regular, color: LAVENDER });

  // Pied de page : coordonnées, date et numéro de page
  const pages = pdf.getPages();
  const printed = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Casablanca" }).format(new Date());
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 40 }, end: { x: W - M, y: 40 }, thickness: 0.5, color: LINE });
    const left = glyphSafe(regular, `Excellence Elboukhari · WhatsApp ${input.whatsapp} · imprimé le ${printed}`);
    p.drawText(left, { x: M, y: 26, size: 7.5, font: regular, color: MUTED });
    const right = `Page ${i + 1} / ${pages.length}`;
    p.drawText(right, { x: W - M - regular.widthOfTextAtSize(right, 7.5), y: 26, size: 7.5, font: regular, color: MUTED });
  });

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
