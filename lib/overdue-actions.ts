"use server";

import { requireRoles } from "@/lib/auth";
import { countStudentsWithoutPhoto, getPaymentBoard } from "@/lib/data";
import { getWorkingMonth } from "@/lib/billing-months";
import { isStaff } from "@/lib/roles";

/** Élèves en retard, à rappeler et sans photo, pour les pastilles du menu. */
export async function getOverdueCounts(): Promise<{ overdue: number; gone: number; nophoto: number }> {
  try {
    const { supabase, profile } = await requireRoles(["admin", "secretary", "associate"]);
    const [board, nophoto] = await Promise.all([
      getPaymentBoard(supabase, await getWorkingMonth(), profile.role),
      isStaff(profile.role) ? countStudentsWithoutPhoto(supabase) : 0,
    ]);
    return { overdue: board.late.length, gone: board.gone.length, nophoto };
  } catch {
    return { overdue: 0, gone: 0, nophoto: 0 };
  }
}
