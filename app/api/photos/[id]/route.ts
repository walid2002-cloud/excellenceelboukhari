import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return new Response("Non connecté", { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role, active").eq("id", userId).maybeSingle();
  if (!profile?.active || !["admin", "secretary"].includes(profile.role)) {
    return new Response("Accès refusé", { status: 403 });
  }
  const { data: student } = await supabase.from("students").select("photo_path").eq("id", id).maybeSingle();
  if (!student?.photo_path) return new Response("Photo absente", { status: 404 });
  const file = await supabase.storage.from("student-photos").download(student.photo_path);
  if (file.error || !file.data) return new Response("Accès refusé", { status: 403 });
  const type = student.photo_path.endsWith(".png")
    ? "image/png"
    : student.photo_path.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";
  return new Response(file.data, {
    headers: { "Content-Type": type, "Cache-Control": "private, no-store" },
  });
}
