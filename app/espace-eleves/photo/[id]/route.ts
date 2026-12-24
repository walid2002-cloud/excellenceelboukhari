import { requireKiosk } from "@/lib/auth";
import { studentPhotoResponse } from "@/lib/student-photo";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Photo d'un élève actif, pour l'espace élèves seulement. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  await requireKiosk();
  const { id } = await context.params;
  if (!UUID.test(id)) return new Response("ما كايناش التصويرة", { status: 404 });
  const admin = createAdminClient();
  const { data } = await admin.from("students").select("photo_path").eq("id", id).eq("status", "active").maybeSingle();
  if (!data?.photo_path) return new Response("ما كايناش التصويرة", { status: 404 });
  return studentPhotoResponse(admin, data.photo_path as string, new URL(request.url).searchParams.get("size") === "thumb");
}
