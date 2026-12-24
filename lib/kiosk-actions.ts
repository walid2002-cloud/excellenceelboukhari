"use server";

import { revalidatePath } from "next/cache";
import { requireKiosk } from "@/lib/auth";
import { placeInSlot, studentSlots } from "@/lib/class-slots";
import type { ClassSlot } from "@/lib/domain/class-slots";
import { studentCode } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

export type KioskStudent = {
  id: string;
  firstName: string;
  lastName: string;
  code: string;
  levelName: string;
  hasPhoto: boolean;
};

export type KioskResult = { ok?: string; error?: string };

export type KioskLevel = { id: string; code: string; name: string; color: string; students: number };

/** Les groupes (niveaux) affichés à l'accueil de l'espace élèves. */
export async function kioskLevels(): Promise<KioskLevel[]> {
  const { supabase } = await requireKiosk();
  const { data, error } = await supabase.rpc("kiosk_levels");
  if (error || !Array.isArray(data)) return [];
  return data.map((row: { id: string; code: string; name: string; color: string; students: number }) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    color: row.color,
    students: Number(row.students ?? 0),
  }));
}

/** Les élèves d'un groupe (noms et identifiant seulement). */
export async function kioskLevelStudents(levelId: string): Promise<KioskStudent[]> {
  const { supabase } = await requireKiosk();
  if (!UUID.test(levelId)) return [];
  const { data, error } = await supabase.rpc("kiosk_level_students", { p_level_id: levelId });
  if (error || !Array.isArray(data)) return [];
  return data.map((row: { id: string; first_name: string; last_name: string; level_code: string; level_name: string; has_photo: boolean }) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    code: studentCode(row.id, row.level_code),
    levelName: row.level_name,
    hasPhoto: Boolean(row.has_photo),
  }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function friendly(message: string | undefined): string {
  if (!message) return "وقع مشكل. عاود.";
  if (/Accès refusé|permission denied/i.test(message)) return "ما عندكش الحق.";
  return message.replace(/^.*?ERROR:\s*/i, "");
}

/** Recherche par nom, prénom ou identifiant (ex. 1BAC-0014). Ne renvoie ni téléphone ni argent. */
export async function kioskSearch(query: string): Promise<KioskStudent[]> {
  const { supabase } = await requireKiosk();
  const q = String(query ?? "").trim().slice(0, 60);
  if (q.length < 2) return [];
  const { data, error } = await supabase.rpc("kiosk_search_students", { p_query: q });
  if (error || !Array.isArray(data)) return [];
  return data.map((row: { id: string; first_name: string; last_name: string; level_code: string; level_name: string; has_photo: boolean }) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    code: studentCode(row.id, row.level_code),
    levelName: row.level_name,
    hasPhoto: Boolean(row.has_photo),
  }));
}

export async function kioskSaveName(studentId: string, firstName: string, lastName: string): Promise<KioskResult> {
  const { supabase } = await requireKiosk();
  if (!UUID.test(studentId)) return { error: "ما لقيناش التلميذ." };
  const { error } = await supabase.rpc("kiosk_update_student_name", {
    p_student_id: studentId,
    p_first_name: String(firstName ?? "").slice(0, 60),
    p_last_name: String(lastName ?? "").slice(0, 60),
  });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/eleves");
  revalidatePath(`/eleves/${studentId}`);
  return { ok: "السمية تسجلات." };
}

/** Photo prise avec la caméra ou téléchargée : enregistrée dans l'espace privé des photos. */
export async function kioskSavePhoto(formData: FormData): Promise<KioskResult> {
  const { supabase } = await requireKiosk();
  const studentId = String(formData.get("student_id") ?? "");
  const file = formData.get("photo");
  if (!UUID.test(studentId)) return { error: "ما لقيناش التلميذ." };
  if (!(file instanceof File) || file.size === 0) return { error: "ختار ولا صوّر تصويرة." };
  if (file.size > 5 * 1024 * 1024) return { error: "التصويرة كبيرة بزاف (كثر من 5 Mo)." };

  // Vérifie le vrai contenu du fichier (pas seulement son nom).
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isWebp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  const ext = isJpeg ? "jpg" : isPng ? "png" : isWebp ? "webp" : null;
  if (!ext) return { error: "ختار تصويرة JPEG ولا PNG ولا WebP." };
  const contentType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

  // L'existence de l'élève (actif) est vérifiée par la base dans kiosk_set_student_photo.
  const path = `${studentId}/${crypto.randomUUID()}.${ext}`;
  const admin = createAdminClient();
  const upload = await admin.storage.from("student-photos").upload(path, bytes, { contentType, upsert: false });
  if (upload.error) return { error: "التصويرة ما تسجلاتش." };

  const { error } = await supabase.rpc("kiosk_set_student_photo", { p_student_id: studentId, p_path: path });
  if (error) {
    await admin.storage.from("student-photos").remove([path]);
    return { error: friendly(error.message) };
  }
  revalidatePath("/eleves");
  revalidatePath(`/eleves/${studentId}`);
  return { ok: "التصويرة تسجلات." };
}

/** Numéros déjà enregistrés, masqués (ex. « 06 •• •• •• 78 »). */
export async function kioskContact(studentId: string): Promise<{ parent: string | null; student: string | null }> {
  const { supabase } = await requireKiosk();
  if (!UUID.test(studentId)) return { parent: null, student: null };
  const { data } = await supabase.rpc("kiosk_student_contact", { p_student_id: studentId });
  const row = Array.isArray(data) ? data[0] : null;
  return { parent: row?.parent_phone_masked ?? null, student: row?.student_phone_masked ?? null };
}

/** Enregistre le numéro de l'élève et/ou d'un parent (les champs vides sont ignorés). */
export async function kioskSavePhones(studentId: string, studentPhone: string, parentPhone: string): Promise<KioskResult> {
  const { supabase } = await requireKiosk();
  if (!UUID.test(studentId)) return { error: "ما لقيناش التلميذ." };
  const pairs: Array<["student" | "parent", string]> = [
    ["student", String(studentPhone ?? "").trim()],
    ["parent", String(parentPhone ?? "").trim()],
  ];
  let saved = 0;
  for (const [field, phone] of pairs) {
    if (!phone) continue;
    const { error } = await supabase.rpc("kiosk_set_student_phone", { p_student_id: studentId, p_field: field, p_phone: phone.slice(0, 20) });
    if (error) return { error: `${field === "student" ? "نمرتك" : "نمرة الوالدين"} : ${friendly(error.message)}` };
    saved += 1;
  }
  if (!saved) return { error: "كتب نمرة وحدة على الأقل." };
  revalidatePath(`/eleves/${studentId}`);
  revalidatePath("/retards");
  return { ok: saved > 1 ? "النمر تسجلو." : "النمرة تسجلات." };
}

/** Les groupes d'horaire que cet élève peut choisir (vide s'il n'est pas concerné). */
export async function kioskSlots(studentId: string): Promise<{ slots: ClassSlot[]; current: string | null }> {
  await requireKiosk();
  if (!UUID.test(studentId)) return { slots: [], current: null };
  return studentSlots(createAdminClient(), studentId);
}

export async function kioskSaveSlot(studentId: string, slotId: string): Promise<KioskResult> {
  const { profile } = await requireKiosk();
  if (!UUID.test(studentId)) return { error: "ما لقيناش التلميذ." };
  const result = await placeInSlot(createAdminClient(), studentId, String(slotId), profile.id);
  if (result.ok) {
    revalidatePath(`/eleves/${studentId}`);
    revalidatePath("/absences");
  }
  return result;
}
