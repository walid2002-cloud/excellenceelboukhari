import { studentPhotoResponse } from "@/lib/student-photo";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const size = url.searchParams.get("size");
  const isThumb = size === "thumb";

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return new Response("خاصك تدخل للحساب", { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role, active").eq("id", userId).maybeSingle();
  if (!profile?.active || !["admin", "secretary"].includes(profile.role)) {
    return new Response("ما عندكش الحق", { status: 403 });
  }
  const { data: student } = await supabase.from("students").select("photo_path").eq("id", id).maybeSingle();
  if (!student?.photo_path) return new Response("ما كايناش التصويرة", { status: 404 });

  return studentPhotoResponse(supabase, student.photo_path as string, isThumb);
}
