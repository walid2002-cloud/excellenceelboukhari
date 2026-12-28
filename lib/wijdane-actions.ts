"use server";

import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth";
import { MAX_STUDENTS, parseWijdane } from "@/lib/domain/wijdane";
import { writeWijdaneFile } from "@/lib/wijdane";

export async function saveWijdane(text: string): Promise<{ ok?: string; error?: string }> {
  await requireViewer();
  const groups = parseWijdane(String(text ?? "").slice(0, 60_000));
  const count = groups.reduce((sum, group) => sum + group.length, 0);
  if (count === 0) return { error: "ما لقينا حتى سمية. حط السميات، كل وحدة فسطر." };
  if (count > MAX_STUDENTS) return { error: `بزاف ديال السميات. الحد هو ${MAX_STUDENTS}.` };
  if (!(await writeWijdaneFile(groups).catch(() => false))) return { error: "الليستة ما تسجلاتش. عاود." };
  revalidatePath("/chouf/wijdane");
  return { ok: "الليستة تسجلات." };
}
