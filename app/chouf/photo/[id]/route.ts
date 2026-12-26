import { requireViewer } from "@/lib/auth";
import { studentPhotoResponse } from "@/lib/student-photo";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Petite photo d'un élève, réservée aux comptes qui voient la page. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await requireViewer();
  const { id } = await context.params;
  if (!UUID.test(id)) return new Response("ما كايناش التصويرة", { status: 404 });
  const admin = createAdminClient();
  const { data } = await admin.from("students").select("photo_path").eq("id", id).maybeSingle();
  if (!data?.photo_path) return new Response("ما كايناش التصويرة", { status: 404 });
  return studentPhotoResponse(admin, data.photo_path as string, true);
}
