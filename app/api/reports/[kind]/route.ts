import { requireUser } from "@/lib/auth";
import {
  getGroupRoster,
  getMonthlyStatement,
  getOverdue,
  getReceipt,
  getSettings,
  getTeacherReport,
} from "@/lib/data";
import { formatDay, formatMonth, parseMonth } from "@/lib/dates";
import { formatDh, fullName } from "@/lib/format";
import { pdfResponse, receiptPdf, tablePdf } from "@/lib/pdf";
import { canSeePayroll, isStaff } from "@/lib/roles";

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  try {
    return await renderReport(request, context);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Le document n'a pas pu être généré.";
    return new Response(message, { status: 500 });
  }
}

async function renderReport(request: Request, context: { params: Promise<{ kind: string }> }) {
  const { kind } = await context.params;
  const { supabase, profile } = await requireUser();
  const url = new URL(request.url);
  const monthValue = url.searchParams.get("mois") ?? undefined;
  const month = monthValue === "tous" ? "all" : parseMonth(monthValue);
  const settings = await getSettings(supabase);

  if (kind === "recu") {
    if (!isStaff(profile.role)) return new Response("Accès refusé", { status: 403 });
    const receipt = await getReceipt(supabase, url.searchParams.get("id") ?? "");
    if (!receipt) return new Response("Reçu introuvable", { status: 404 });
    const bytes = await receiptPdf({ ...receipt, whatsapp: settings.whatsapp });
    return pdfResponse(bytes, `${receipt.receipt}.pdf`);
  }

  if (kind === "groupe") {
    if (!isStaff(profile.role)) return new Response("Accès refusé", { status: 403 });
    const roster = await getGroupRoster(supabase, url.searchParams.get("id") ?? "", month === "all" ? parseMonth(undefined) : month);
    if (!roster) return new Response("Groupe introuvable", { status: 404 });
    const bytes = await tablePdf({
      title: roster.group.name,
      period: formatMonth(roster.month),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Élève", width: 160 },
        { title: "Téléphone", width: 110 },
        { title: "Formule", width: 150 },
        { title: "Reste", width: 90, align: "right" },
      ],
      rows: roster.rows.map((row) => [
        fullName(row.firstName, row.lastName),
        row.parentPhone ?? "—",
        row.formula || "—",
        formatDh(row.remaining),
      ]),
      totalLabel: "Élèves inscrits",
      totalValue: String(roster.rows.length),
    });
    return pdfResponse(bytes, `groupe-${roster.group.name}.pdf`);
  }

  if (kind === "retards") {
    const report = await getOverdue(supabase, month, profile.role);
    const period = month === "all" ? "Toutes les échéances dépassées" : formatMonth(month);
    const bytes = await tablePdf({
      title: "Retards",
      period,
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Élève", width: 150 },
        { title: "Niveau", width: 55 },
        { title: "Période", width: 100 },
        { title: "Dû", width: 70, align: "right" },
        { title: "Encaissé", width: 70, align: "right" },
        { title: "Reste", width: 70, align: "right" },
      ],
      rows: report.rows.map((row) => [
        row.studentName,
        row.levelCode,
        formatMonth(row.periodMonth),
        formatDh(row.amountDue),
        formatDh(row.paid),
        formatDh(row.remaining),
      ]),
      totalLabel: "Reste à encaisser",
      totalValue: formatDh(report.totalRemaining),
    });
    return pdfResponse(bytes, "retards.pdf");
  }

  if (kind === "professeur") {
    if (!canSeePayroll(profile.role)) return new Response("Accès refusé", { status: 403 });
    const teacherId = url.searchParams.get("id") ?? undefined;
    const report = await getTeacherReport(supabase, month === "all" ? parseMonth(undefined) : month, teacherId);
    const bytes = await tablePdf({
      title: teacherId ? report.teachers[0]?.name ?? "Professeur" : "Parts professeurs",
      period: formatMonth(month === "all" ? parseMonth(undefined) : month),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Professeur", width: 120 },
        { title: "Élève", width: 120 },
        { title: "Matière", width: 90 },
        { title: "Calculé", width: 70, align: "right" },
        { title: "Payable", width: 70, align: "right" },
      ],
      rows: report.lines.map((line) => [
        line.teacherName,
        line.studentName,
        line.subjectName,
        line.missingRule ? "À renseigner" : formatDh(line.calculated),
        formatDh(line.payable),
      ]),
      totalLabel: "Reste à verser",
      totalValue: formatDh(report.totals.remaining),
    });
    return pdfResponse(bytes, "professeurs.pdf");
  }

  if (kind === "bilan") {
    if (!canSeePayroll(profile.role)) return new Response("Accès refusé", { status: 403 });
    const periodMonth = month === "all" ? parseMonth(undefined) : month;
    const statement = await getMonthlyStatement(supabase, periodMonth, profile.role);
    const bytes = await tablePdf({
      title: "Bilan mensuel",
      period: formatMonth(periodMonth),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Indicateur", width: 250 },
        { title: "Montant", width: 180, align: "right" },
      ],
      rows: [
        ["Élèves actifs", String(statement.dashboard.activeStudents)],
        ["Encaissements", formatDh(statement.dashboard.collected)],
        ["Retard du mois", formatDh(statement.overdue.totalRemaining)],
        ["Parts calculées", formatDh(statement.payroll?.totals.calculated ?? 0)],
        ["Parts versées", formatDh(statement.payroll?.totals.paid ?? 0)],
        ["Reste à verser", formatDh(statement.payroll?.totals.remaining ?? 0)],
      ],
      totalLabel: `Encaissé au ${formatDay(periodMonth)}`,
      totalValue: formatDh(statement.dashboard.collected),
    });
    return pdfResponse(bytes, `bilan-${periodMonth.slice(0, 7)}.pdf`);
  }

  return new Response("Rapport inconnu", { status: 404 });
}
