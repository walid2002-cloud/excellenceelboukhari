"use server";

import { createDecipheriv } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth";
import { MAX_STUDENTS, parseWijdane } from "@/lib/domain/wijdane";
import { readWijdane, writeWijdaneFile } from "@/lib/wijdane";
import { WIJDANE_SEED } from "@/lib/wijdane-seed";

export async function saveWijdane(text: string): Promise<{ ok?: string; error?: string }> {
  await requireViewer();
  const groups = parseWijdane(String(text ?? "").slice(0, 60_000));
  const count = groups.reduce((sum, group) => sum + group.length, 0);
  if (count === 0) return { error: "ما لقينا حتى سمية. حط السميات، كل وحدة فسطر." };
  if (count > MAX_STUDENTS) return { error: `بزاف ديال السميات. الحد هو ${MAX_STUDENTS}.` };
  if (!(await writeWijdaneFile(groups).catch(() => false))) return { error: "الليستة ما تسجلاتش. عاود." };
  // On relit : « enregistré » seulement si la liste est vraiment là.
  const saved = await readWijdane().catch(() => []);
  if (saved.length === 0) return { error: "الليستة تصيفطات ولكن ما لقيناهاش من بعد. عاود." };
  revalidatePath("/chouf/wijdane");
  return { ok: "الليستة تسجلات." };
}

/** Enregistre la première liste avec la clé du lien. Ne remplace jamais une liste déjà enregistrée. */
export async function fillWijdane(key: string): Promise<{ ok?: string; error?: string }> {
  await requireViewer();
  if (!/^[0-9a-f]{32}$/.test(String(key))) return { error: "الليان ماشي صحيح." };
  let text: string;
  try {
    const data = Buffer.from(WIJDANE_SEED, "base64");
    const decipher = createDecipheriv("aes-128-gcm", Buffer.from(key, "hex"), data.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(data.subarray(-16));
    text = Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString("utf8");
  } catch {
    return { error: "الليان ماشي صحيح." };
  }
  const known = await readWijdane().catch(() => null);
  if (!known) return { error: "الليستة ما تسجلاتش. عاود." };
  if (known.length > 0) return { ok: "الليستة كاينة ديجا." };
  return saveWijdane(text);
}
