import { requireViewer } from "@/lib/auth";
import { getTeacherSheet } from "@/lib/data";
import { todayInCasablanca } from "@/lib/dates";
import { pdfResponse } from "@/lib/pdf";
import { createAdminClient } from "@/lib/supabase/admin";
import { teacherSheetPdf } from "@/lib/teacher-sheet-pdf";

/** PDF des élèves d'un prof, réservé aux comptes qui voient déjà la page. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await requireViewer();
  const { id } = await context.params;
  const today = todayInCasablanca();
  const sheet = await getTeacherSheet(createAdminClient(), id, today);
  if (!sheet) return new Response("هاد الأستاذ ما لقيناهش", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const slug = sheet.teacher.name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "prof";
  return pdfResponse(await teacherSheetPdf({ ...sheet, today }), `eleves-${slug}-${today.slice(0, 7)}.pdf`);
}
