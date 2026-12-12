"use server";

import { requireRoles } from "@/lib/auth";
import { getOverdue } from "@/lib/data";

/** Nombre d'élèves en retard, pour la pastille du menu. */
export async function getOverdueStudentCount(): Promise<number> {
  try {
    const { supabase, profile } = await requireRoles(["admin", "secretary", "associate"]);
    const report = await getOverdue(supabase, "all", profile.role);
    return new Set(report.rows.map((row) => row.studentId)).size;
  } catch {
    return 0;
  }
}
