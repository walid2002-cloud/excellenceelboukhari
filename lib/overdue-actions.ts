"use server";

import { requireRoles } from "@/lib/auth";
import { getPaymentBoard } from "@/lib/data";
import { currentMonth } from "@/lib/dates";

/** Élèves en retard et élèves à rappeler, pour les pastilles du menu. */
export async function getOverdueCounts(): Promise<{ overdue: number; gone: number }> {
  try {
    const { supabase, profile } = await requireRoles(["admin", "secretary", "associate"]);
    const board = await getPaymentBoard(supabase, currentMonth(), profile.role);
    return { overdue: board.late.length, gone: board.gone.length };
  } catch {
    return { overdue: 0, gone: 0 };
  }
}
