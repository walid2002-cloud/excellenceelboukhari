import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { currentMonth, shiftMonth, todayInCasablanca } from "@/lib/dates";
import { freeSubject, missingSlotSubject, slotById, slotsFor, type ClassSlot } from "@/lib/domain/class-slots";

type Admin = ReturnType<typeof createAdminClient>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type StudentSlots = { slots: ClassSlot[]; current: string | null; missingSubject: string | null };

/** Les groupes d'horaire proposés à cet élève (ses matières en cours), et celui qu'il a déjà. Une panne lève une erreur. */
export async function studentSlots(admin: Admin, studentId: string): Promise<StudentSlots> {
  const month = currentMonth();
  const today = todayInCasablanca();
  const [studentRow, enrollmentRows, memberRows] = await Promise.all([
    admin.from("students").select("status, level:levels(code)").eq("id", studentId).maybeSingle(),
    admin.from("enrollments").select("start_month, end_month, effective_on, plan:plans(plan_subjects(subject:subjects(code)))").eq("student_id", studentId),
    admin.from("group_members").select("group_id").eq("student_id", studentId).is("left_on", null),
  ]);
  const failure = studentRow.error ?? enrollmentRows.error ?? memberRows.error;
  if (failure) throw new Error(failure.message);
  const [student, enrollments, members] = [studentRow.data, enrollmentRows.data, memberRows.data];
  if ((student as Row | null)?.status !== "active") return { slots: [], current: null, missingSubject: null };
  const subjects = ((enrollments ?? []) as Row[])
    // Même règle que la base : un inscrit après le 25 suit déjà les cours, facturés le mois suivant.
    .filter((row) => (!row.end_month || row.end_month >= month)
      && (row.start_month <= month || (row.effective_on && row.effective_on <= today && row.start_month === shiftMonth(`${row.effective_on.slice(0, 7)}-01`, 1))))
    .flatMap((row) => ((row.plan?.plan_subjects ?? []) as Row[]).map((item) => item.subject?.code as string));
  const levelCode = (student as Row).level?.code ?? "";
  const free = freeSubject({ levelCode, enrollments: (enrollments ?? []).length, inClass: (members ?? []).length > 0 });
  if (free) subjects.push(free);
  const slots = slotsFor(levelCode, subjects);
  const ids = new Set(((members ?? []) as Row[]).map((row) => row.group_id as string));
  return { slots, current: slots.find((slot) => ids.has(slot.id))?.id ?? null, missingSubject: missingSlotSubject(levelCode, subjects) };
}

/** Place l'élève dans son groupe d'horaire et le retire des autres groupes de la même matière. */
export async function placeInSlot(admin: Admin, studentId: string, slotId: string, actorId: string): Promise<{ ok?: string; error?: string }> {
  const failed = { error: "الكروب ما تسجلش. عاود." };
  const slot = slotById(slotId);
  if (!slot) return { error: "ما لقيناش هاد الكروب." };
  const info = await studentSlots(admin, studentId).catch(() => null);
  if (!info) return failed;
  const { slots, current } = info;
  if (!slots.some((item) => item.id === slot.id)) return { error: `هاد التلميذ ما كيقراش ${slot.subjectCode}.` };
  const ok = { ok: `تسجل فالكروب ${slot.number}.` };

  const { data: groups, error: groupsError } = await admin
    .from("groups")
    .select("id, teacher_id, level_id, subject_id, active, level:levels!inner(code), subject:subjects!inner(code)")
    .eq("level.code", slot.levelCode).eq("subject.code", slot.subjectCode).order("created_at");
  const main = ((groups ?? []) as Row[]).find((group) => group.active && !slotById(group.id));
  if (groupsError || !main) return failed;

  // Le groupe d'horaire naît au premier choix, avec le prof du groupe principal.
  const saved = await admin.from("groups").upsert({
    id: slot.id, name: `${slot.levelCode} ${slot.subjectCode} Groupe ${slot.number}`, level_id: main.level_id, subject_id: main.subject_id,
    teacher_id: main.teacher_id, weekday: slot.weekday, start_time: slot.start, end_time: slot.end, active: true,
  });
  if (saved.error) return failed;

  const today = todayInCasablanca();
  // On ajoute avant de retirer : une coupure ne laisse jamais l'élève sans groupe.
  if (current !== slot.id) {
    const added = await admin.from("group_members").insert({ student_id: studentId, group_id: slot.id, joined_on: today });
    // 23505 : déjà dans ce groupe (double clic).
    if (added.error && added.error.code !== "23505") return failed;
  }
  const others = ((groups ?? []) as Row[]).map((group) => group.id as string).filter((id) => id !== slot.id);
  const left = await admin.from("group_members").update({ left_on: today })
    .eq("student_id", studentId).is("left_on", null).lte("joined_on", today).in("group_id", others);
  if (left.error) return failed;

  if (current !== slot.id) {
    await admin.from("audit_log").insert({
      actor_id: actorId, action: "student_slot_chosen", entity: "students", entity_id: studentId, details: { slot: slot.number, subject: slot.subjectCode },
    });
  }
  return ok;
}
