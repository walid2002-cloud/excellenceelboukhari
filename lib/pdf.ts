import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage, type PDFImage } from "pdf-lib";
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
  const drawHead = (page: PDFPage, y: number) => {
    page.drawRectangle({ x: 32, y: y - 6, width: 531, height: 22, color: LAVENDER });
    let x = 40;
    columns.forEach((column) => {
      page.drawText(glyphSafe(assets.medium, column.title), { x, y, size: 8, font: assets.medium, color: NIGHT });
      x += column.width;
    });
    return y - 20;
  };
  state.cursor = drawHead(state.page, state.cursor);
  rows.forEach((row) => {
    if (state.cursor < 64) {
      const next = newPage(pdf, assets.logo, assets.semibold, assets.regular, meta.title, meta.period, meta.whatsapp);
      state.page = next.page;
      state.cursor = drawHead(next.page, next.cursor);
    }
    let x = 40;
    row.forEach((cell, index) => {
      const column = columns[index];
      const text = glyphSafe(assets.regular, cell.length > 42 ? `${cell.slice(0, 40)}…` : cell);
      const width = assets.regular.widthOfTextAtSize(text, 9);
      const drawX = column.align === "right" ? x + column.width - width - 12 : x;
      state.page.drawText(text, { x: drawX, y: state.cursor, size: 9, font: assets.regular, color: NIGHT });
      x += column.width;
    });
    state.cursor -= 16;
  });
  return state.cursor;
}

function drawTotal(page: PDFPage, y: number, semibold: PDFFont, label: string, value: string) {
  page.drawRectangle({ x: 32, y: y - 10, width: 531, height: 28, color: LAVENDER });
  page.drawText(glyphSafe(semibold, label), { x: 40, y: y, size: 10, font: semibold, color: NIGHT });
  page.drawText(glyphSafe(semibold, value), { x: 380, y: y, size: 12, font: semibold, color: BLUE });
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

export async function tablePdf(input: {
  title: string;
  period: string;
  whatsapp: string;
  columns: Column[];
  rows: string[][];
  totalLabel: string;
  totalValue: string;
}) {
  const { pdf, regular, medium, semibold, logo } = await document();
  const first = newPage(pdf, logo, semibold, regular, input.title, input.period, input.whatsapp);
  const state = { page: first.page, cursor: first.cursor };
  drawTable(pdf, state, { logo, semibold, medium, regular }, input, input.columns, input.rows);
  if (state.cursor < 80) {
    const next = newPage(pdf, logo, semibold, regular, input.title, input.period, input.whatsapp);
    state.page = next.page;
    state.cursor = next.cursor;
  }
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
