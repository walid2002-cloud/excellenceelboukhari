import { pageMonth } from "@/lib/billing-months";
import { unstable_rethrow } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  getGroupRoster,
  getLevels,
  getMonthlyStatement,
  getOverdue,
  getPaymentBoard,
  getReceipt,
  getSalaryCharges,
  getSettings,
  getStudentsWithoutPhoto,
  getTeacherReport,
  listCenterExpenses,
  listStudents,
} from "@/lib/data";
import { monthEnd, todayInCasablanca } from "@/lib/dates";
import { fullName, studentCode } from "@/lib/format";
import { formatDay, formatDh, formatMonth, levelLabel } from "@/lib/print-format";
import { levelRosterPdf, pdfResponse, receiptPdf, tablePdf } from "@/lib/pdf";
import { studentThumbs } from "@/lib/student-photo";
import { teacherPdf } from "@/lib/teacher-pdf";
import { canSeeCharges, canSeePayroll, isStaff } from "@/lib/roles";

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  try {
    return await renderReport(request, context);
  } catch (error) {
    // Non connecté ou rôle refusé : on laisse passer la redirection vers la connexion.
    unstable_rethrow(error);
    const message = error instanceof Error ? error.message : "Le document n'a pas pu être généré.";
    return new Response(message, { status: 500 });
  }
}

async function renderReport(request: Request, context: { params: Promise<{ kind: string }> }) {
  const { kind } = await context.params;
  const { supabase, profile } = await requireUser();
  const url = new URL(request.url);
  const monthValue = url.searchParams.get("mois") ?? undefined;
  const month = monthValue === "tous" ? "all" : (await pageMonth(monthValue));
  const settings = await getSettings(supabase);

  if (kind === "recu") {
    if (!isStaff(profile.role)) return new Response("Accès refusé", { status: 403 });
    const receipt = await getReceipt(supabase, url.searchParams.get("id") ?? "");
    if (!receipt) return new Response("Reçu introuvable", { status: 404 });
    const bytes = await receiptPdf({ ...receipt, studentCode: studentCode(receipt.studentId, receipt.level), whatsapp: settings.whatsapp });
    return pdfResponse(bytes, `${receipt.receipt}.pdf`);
  }

  if (kind === "groupe") {
    if (!isStaff(profile.role)) return new Response("Accès refusé", { status: 403 });
    const levelId = url.searchParams.get("niveau");
    const periodMonth = month === "all" ? (await pageMonth(undefined)) : month;

    if (levelId) {
      const [levels, students] = await Promise.all([
        getLevels(supabase),
        listStudents(supabase, { level: levelId, status: "active", month: periodMonth }),
      ]);
      const level = levels.find((item) => item.id === levelId);
      if (!level) return new Response("Groupe introuvable", { status: 404 });
      const title = levelLabel(level.code);
      const rows = [...students]
        .sort((a, b) => fullName(a.firstName, a.lastName).localeCompare(fullName(b.firstName, b.lastName), "fr"))
        .map((student) => {
          const remaining =
            student.paymentStatus === "none" || student.paymentStatus === "paid" ? 0 : Math.max(0, student.monthly - student.paid);
          return {
            code: studentCode(student.id, level.code),
            name: fullName(student.firstName, student.lastName),
            phone: student.parentPhone,
            subjects: student.subjects,
            monthly: student.monthly,
            paid: student.paid,
            remaining,
            status: student.paymentStatus,
          };
        });
      const bytes = await levelRosterPdf({
        title: `Groupe ${title}`,
        subtitle: `${level.name} · ${formatMonth(periodMonth)} · ${students.length} élève${students.length > 1 ? "s" : ""}`,
        whatsapp: settings.whatsapp,
        levelColor: level.color,
        rows,
      });
      return pdfResponse(bytes, `groupe-${level.code.toLowerCase()}.pdf`);
    }

    const roster = await getGroupRoster(supabase, url.searchParams.get("id") ?? "", periodMonth);
    if (!roster) return new Response("Groupe introuvable", { status: 404 });
    const bytes = await tablePdf({
      title: roster.group.name,
      period: formatMonth(roster.month),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Élève", width: 140 },
        { title: "Formule", width: 280 },
        { title: "Reste", width: 95, align: "right" },
      ],
      rows: roster.rows.map((row) => [
        [fullName(row.firstName, row.lastName), row.parentPhone ?? "—"].join("\n"),
        row.formula || "—",
        formatDh(row.remaining),
      ]),
      totalLabel: "Élèves inscrits",
      totalValue: String(roster.rows.length),
    });
    return pdfResponse(bytes, `groupe-${roster.group.name}.pdf`);
  }

  if (kind === "absences") {
    if (!isStaff(profile.role)) return new Response("Accès refusé", { status: 403 });
    const groupId = url.searchParams.get("groupe") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(groupId)) return new Response("Classe introuvable", { status: 404 });
    const periodMonth = month === "all" ? (await pageMonth(undefined)) : month;
    const [groupResult, absencesResult] = await Promise.all([
      supabase
        .from("groups")
        .select("name, subject:subjects(name), level:levels(name)")
        .eq("id", groupId)
        .maybeSingle(),
      supabase
        .from("absences")
        .select("student_id, session_date")
        .eq("group_id", groupId)
        .gte("session_date", periodMonth)
        .lte("session_date", monthEnd(periodMonth))
        .order("session_date"),
    ]);
    if (!groupResult.data) return new Response("Classe introuvable", { status: 404 });
    const absences = (absencesResult.data ?? []) as { student_id: string; session_date: string }[];
    const ids = [...new Set(absences.map((row) => row.student_id))];
    const { data: students } = ids.length
      ? await supabase.from("students").select("id, first_name, last_name").in("id", ids)
      : { data: [] as { id: string; first_name: string; last_name: string }[] };
    const names = new Map(
      ((students ?? []) as { id: string; first_name: string; last_name: string }[]).map((row) => [
        row.id,
        `${row.first_name} ${row.last_name}`,
      ]),
    );
    const byStudent = new Map<string, string[]>();
    absences.forEach((row) => {
      const list = byStudent.get(row.student_id) ?? [];
      list.push(formatDay(row.session_date));
      byStudent.set(row.student_id, list);
    });
    const subject = (groupResult.data.subject as unknown as { name: string } | null)?.name ?? "";
    const level = (groupResult.data.level as unknown as { name: string } | null)?.name ?? "";
    const rows = [...byStudent.entries()]
      .map(([id, dates]) => ({ name: names.get(id) ?? "Élève", dates }))
      .sort((a, b) => b.dates.length - a.dates.length || a.name.localeCompare(b.name, "fr"))
      .map((row) => [row.name, String(row.dates.length), row.dates.join(", ")]);
    const bytes = await tablePdf({
      title: `Absences · ${level} · ${subject}`,
      period: `${formatMonth(periodMonth)} · ${groupResult.data.name}`,
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Élève", width: 170 },
        { title: "Absences", width: 60, align: "right" },
        { title: "Dates", width: 285 },
      ],
      rows,
      totalLabel: "Total absences",
      totalValue: String(absences.length),
    });
    return pdfResponse(bytes, `absences-${groupResult.data.name}-${monthValue ?? "mois"}.pdf`);
  }

  const wanted = url.searchParams.get("liste");
  if (kind === "sans-photo") {
    if (!isStaff(profile.role)) return new Response("Accès refusé", { status: 403 });
    const board = await getStudentsWithoutPhoto(supabase);
    const only = url.searchParams.get("niveau");
    const levels = board.levels.filter((level) => level.missing > 0 && (!only || level.code === only));
    const bytes = await tablePdf({
      title: "Élèves sans photo",
      period: formatDay(todayInCasablanca()),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Élève", width: 190 },
        { title: "Téléphone élève", width: 110 },
        { title: "Téléphone parents", width: 110 },
        { title: "Photo faite", width: 90 },
      ],
      sections: levels.map((level) => ({
        heading: `${levelLabel(level.code)} · ${level.missing}`,
        rows: board.missing.filter((row) => row.levelCode === level.code).map((row) => [row.name, row.studentPhone ?? "manque", row.parentPhone ?? "manque", "[   ]"]),
      })),
      totalLabel: "Élèves sans photo",
      totalValue: String(levels.reduce((sum, level) => sum + level.missing, 0)),
    });
    return pdfResponse(bytes, "sans-photo.pdf");
  }

  if (kind === "retards" && (wanted === "late" || wanted === "gone")) {
    const rows = (await getPaymentBoard(supabase, month === "all" ? await pageMonth(undefined) : month, profile.role))[wanted];
    const bytes = await tablePdf({
      title: wanted === "gone" ? "Ne viennent plus" : "Retards",
      period: formatDay(todayInCasablanca()),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Élève", width: 170 },
        { title: "Niveau", width: 55 },
        { title: "Téléphone", width: 110 },
        { title: "Jours de retard", width: 90, align: "right" },
        { title: "Montant", width: 90, align: "right" },
      ],
      rows: rows.map((row) => [row.name, row.levelCode, row.parentPhone || row.studentPhone || "—", String(row.daysLate), formatDh(row.remaining)]),
      totalLabel: "Total",
      totalValue: formatDh(rows.reduce((sum, row) => sum + row.remaining, 0)),
    });
    return pdfResponse(bytes, `${wanted === "gone" ? "ne-viennent-plus" : "retards"}.pdf`);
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
    const periodMonth = month === "all" ? (await pageMonth(undefined)) : month;

    // Un prof : ses élèves en photo et son salaire, prêt à lui envoyer.
    if (teacherId) {
      const groupId = url.searchParams.get("groupe");
      const [report, { byTeacher }, { data: teacher }] = await Promise.all([
        getTeacherReport(supabase, periodMonth, teacherId),
        getSalaryCharges(supabase, periodMonth),
        supabase.from("teachers").select("full_name").eq("id", teacherId).maybeSingle(),
      ]);
      if (!teacher) return new Response("هاد الأستاذ ما لقيناهش", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      const lines = report.lines.filter((line) => line.teacherId === teacherId && (!groupId || line.groupId === groupId));
      const photos = await studentThumbs(supabase, [...new Set(lines.map((line) => line.studentId))]);
      const name = (teacher.full_name as string).trim();
      const slug = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "prof";
      const given = groupId ? undefined : (report.teachers.find((item) => item.id === teacherId)?.paid ?? 0) + (byTeacher.get(teacherId) ?? 0);
      return pdfResponse(await teacherPdf({ name, month: periodMonth, lines, given, photos }), `prof-${slug}-${periodMonth.slice(0, 7)}.pdf`);
    }

    const report = await getTeacherReport(supabase, periodMonth);
    const bytes = await tablePdf({
      title: "Parts professeurs",
      period: formatMonth(periodMonth),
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
    const periodMonth = month === "all" ? (await pageMonth(undefined)) : month;
    const statement = await getMonthlyStatement(supabase, periodMonth, profile.role);
    const cash = statement.cash;
    const bytes = await tablePdf({
      title: "Bilan mensuel",
      period: formatMonth(periodMonth),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Indicateur", width: 280 },
        { title: "Montant", width: 150, align: "right" },
      ],
      rows: [
        ["Encaissements élèves", formatDh(cash.collected)],
        ["Rémunérations professeurs versées", formatDh(cash.teacherPaid)],
        ["Charges du centre payées", formatDh(cash.chargesPaid)],
        ["Solde de trésorerie", formatDh(cash.cashBalance)],
        ["Impayés élèves", formatDh(statement.overdue.totalRemaining)],
        ["Rémunérations restant à verser", formatDh(statement.payroll?.totals.remaining ?? 0)],
        ["Charges restant à payer", formatDh(cash.chargesRemaining)],
        ["Élèves actifs", String(statement.dashboard.activeStudents)],
      ],
      totalLabel: "Solde de trésorerie",
      totalValue: formatDh(cash.cashBalance),
    });
    return pdfResponse(bytes, `bilan-${periodMonth.slice(0, 7)}.pdf`);
  }

  if (kind === "charges") {
    if (!canSeeCharges(profile.role)) return new Response("Accès refusé", { status: 403 });
    const periodMonth = month === "all" ? (await pageMonth(undefined)) : month;
    const category = url.searchParams.get("categorie") ?? undefined;
    const status = url.searchParams.get("statut") ?? undefined;
    const report = await listCenterExpenses(supabase, {
      month: month === "all" ? undefined : periodMonth,
      category,
      status,
    });
    const bytes = await tablePdf({
      title: "Charges du centre",
      period: month === "all" ? "Toutes périodes" : formatMonth(periodMonth),
      whatsapp: settings.whatsapp,
      columns: [
        { title: "Libellé", width: 140 },
        { title: "Catégorie", width: 100 },
        { title: "Échéance", width: 70 },
        { title: "Dû", width: 60, align: "right" },
        { title: "Payé", width: 60, align: "right" },
        { title: "Reste", width: 60, align: "right" },
      ],
      rows: [
        ...report.rows.map((row) => [
          row.label,
          row.categoryName,
          formatDay(row.dueDate),
          formatDh(row.amountDue),
          formatDh(row.paid),
          formatDh(row.remaining),
        ]),
        [
          "TOTAL",
          "",
          "",
          formatDh(report.totals.due),
          formatDh(report.totals.paid),
          formatDh(report.totals.remaining),
        ],
      ],
      totalLabel: "Engagé · Payé · Reste",
      totalValue: `${formatDh(report.totals.due)} · ${formatDh(report.totals.paid)} · ${formatDh(report.totals.remaining)}`,
    });
    return pdfResponse(bytes, "charges.pdf");
  }

  return new Response("Rapport inconnu", { status: 404 });
}
