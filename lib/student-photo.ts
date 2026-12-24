import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";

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

const THUMB = 120;
const PARALLEL = 10;
const TIME_LIMIT_MS = 25_000;

/** Petites photos carrées des élèves, pour un PDF. Une photo absente ou illisible est simplement laissée de côté. */
export async function studentThumbs(db: SupabaseClient, studentIds: string[]): Promise<Map<string, Uint8Array>> {
  const thumbs = new Map<string, Uint8Array>();
  const queue: { id: string; path: string }[] = [];
  for (let start = 0; start < studentIds.length; start += 100) {
    const { data, error } = await db.from("students").select("id, photo_path").in("id", studentIds.slice(start, start + 100)).not("photo_path", "is", null);
    if (error) console.error("Photos du PDF :", error.message);
    for (const row of data ?? []) queue.push({ id: row.id as string, path: row.photo_path as string });
  }

  const bucket = db.storage.from("student-photos");
  let resizable = true;
  const load = async (path: string) => {
    if (resizable) {
      const small = await bucket.download(path, { transform: { width: THUMB, height: THUMB, resize: "cover", quality: 80 } });
      if (small.data) return small.data;
    }
    const full = await bucket.download(path);
    // Les miniatures sont désactivées chez Supabase : inutile de les redemander pour chaque élève.
    if (full.data) resizable = false;
    return full.data;
  };
  const limit = Date.now() + TIME_LIMIT_MS;
  const work = async () => {
    for (let next = queue.shift(); next && Date.now() < limit; next = queue.shift()) {
      try {
        const file = await load(next.path);
        if (!file) continue;
        // « rotate » remet droites les photos prises avec un téléphone tourné.
        const image = await sharp(Buffer.from(await file.arrayBuffer())).rotate().resize(THUMB, THUMB, { fit: "cover" }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer();
        thumbs.set(next.id, new Uint8Array(image));
      } catch (error) {
        console.error("Photo illisible pour le PDF :", error instanceof Error ? error.message : error);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return thumbs;
}
