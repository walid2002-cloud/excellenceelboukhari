import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/** Envoie la photo privée d'un élève. L'accès est vérifié par la route qui appelle. */
export async function studentPhotoResponse(db: SupabaseClient, path: string, isThumb: boolean): Promise<Response> {
  const bucket = db.storage.from("student-photos");
  let file = isThumb
    ? await bucket.download(path, { transform: { width: 96, height: 96, resize: "cover", quality: 75 } })
    : await bucket.download(path);
  // Les miniatures peuvent être désactivées chez Supabase : on envoie alors la photo entière.
  if ((file.error || !file.data) && isThumb) file = await bucket.download(path);
  if (file.error || !file.data) return new Response("ما عندكش الحق", { status: 403 });

  const type = path.endsWith(".png") ? "image/png" : path.endsWith(".webp") ? "image/webp" : "image/jpeg";
  return new Response(file.data, {
    headers: { "Content-Type": type, "Cache-Control": "private, max-age=300, stale-while-revalidate=3600" },
  });
}
