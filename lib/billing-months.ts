import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentMonth, monthEnd, parseMonth, shiftMonth, todayInCasablanca } from "@/lib/dates";
import { FIRST_MANAGED_MONTH } from "@/lib/domain/money-month";
import { dueDayOf, withRest } from "@/lib/domain/pay-kind";

type Admin = ReturnType<typeof createAdminClient>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

/** Le mois ouvert au centre : un nouveau mois ne commence que quand l'administrateur clique. */
export const getWorkingMonth = cache(async (): Promise<string> => {
  const { data, error } = await createAdminClient().from("audit_log").select("details").eq("action", "month_started");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map((row) => String(row.details?.month ?? "")).filter((month) => /^\d{4}-\d{2}-01$/.test(month))
    .reduce((max, month) => (month > max ? month : max), FIRST_MANAGED_MONTH);
});

/** Le mois d'une page : celui de l'adresse, sinon le mois ouvert. */
export async function pageMonth(value: string | undefined): Promise<string> {
  return value ? parseMonth(value) : getWorkingMonth();
}

/** Le mois qu'on peut commencer maintenant, ou rien si on est déjà en avance sur le calendrier. */
export function nextToStart(working: string): string | null {
  const next = shiftMonth(working, 1);
  return next <= shiftMonth(currentMonth(), 1) ? next : null;
}

/** Mois qu'on peut choisir pour un paiement ou une inscription : d'octobre au mois qui suit. */
export function monthChoices(working: string): string[] {
  const calendar = currentMonth();
  const last = working > calendar ? working : shiftMonth(calendar, 1);
  const first = shiftMonth(working, -5) > "2026-10-01" ? shiftMonth(working, -5) : "2026-10-01";
  const months: string[] = [];
  for (let month = first; month <= last; month = shiftMonth(month, 1)) months.push(month);
  return months;
}

export async function dueDay(admin: Admin): Promise<number> {
  return Number((check(await admin.from("app_settings").select("due_day").eq("id", 1).maybeSingle()) as Row | null)?.due_day ?? 5);
}

const covers = (row: Row, month: string) => row.start_month <= month && (!row.end_month || row.end_month >= month);

/** Crée ce que l'élève doit pour un mois (jamais en double). Rend le nombre de matières facturées ce mois-là. */
export async function billMonth(admin: Admin, studentId: string, month: string, due?: string): Promise<number> {
  const [enrollments, existing, skips, day] = await Promise.all([
    admin.from("enrollments").select("id, start_month, end_month, monthly_amount_dh, first_month_pct").eq("student_id", studentId).then((r) => check(r) as Row[]),
    admin.from("installments").select("enrollment_id").eq("student_id", studentId).eq("period_month", month).then((r) => check(r) as Row[]),
    admin.from("installment_skips").select("enrollment_id, enrollment:enrollments!inner(student_id)").eq("period_month", month).eq("enrollment.student_id", studentId).then((r) => check(r) as Row[]),
    dueDay(admin),
  ]);
  const known = new Set([...existing, ...skips].map((row) => row.enrollment_id));
  const rows = enrollments.filter((row) => covers(row, month) && !known.has(row.id)).map((row) => ({
    enrollment_id: row.id, student_id: studentId, period_month: month, due_date: due ?? dueDayOf(month, day),
    amount_due_dh: row.start_month === month && row.first_month_pct < 100
      ? Math.max(1, Math.round((row.monthly_amount_dh * row.first_month_pct) / 100)) : row.monthly_amount_dh,
  }));
  if (rows.length > 0) check(await admin.from("installments").upsert(rows, { onConflict: "enrollment_id,period_month", ignoreDuplicates: true }));
  return existing.length + rows.length;
}

/** Facture un mois choisi par l'administrateur, même avant l'inscription (l'élève commence alors ce mois-là). */
export async function openMonth(admin: Admin, studentId: string, month: string): Promise<string | null> {
  if (await billMonth(admin, studentId, month) > 0) return null;
  const enrollments = check(await admin.from("enrollments").select("id, start_month").eq("student_id", studentId).order("start_month")) as Row[];
  const first = enrollments[0]?.start_month as string | undefined;
  if (!first || first <= month) return "هاد التلميذ ما كانش كيقرا فهاد الشهر.";
  check(await admin.from("enrollments").update({ start_month: month }).in("id", enrollments.filter((row) => row.start_month === first).map((row) => row.id)));
  await joinFrom(admin, studentId, month);
  return await billMonth(admin, studentId, month) > 0 ? null : "هاد التلميذ ما كانش كيقرا فهاد الشهر.";
}

/** L'élève est dans la classe de son prof dès ce mois-là : son prof est payé pour lui. */
export async function joinFrom(admin: Admin, studentId: string, month: string) {
  check(await admin.from("group_members").update({ joined_on: month }).eq("student_id", studentId).is("left_on", null).gt("joined_on", monthEnd(month)));
}

type Bill = { id: string; enrollment_id: string; period_month: string; due_date: string; amount_due_dh: number; paid: number; receipts: number; enrollment: Row; payments: Row[] };

async function bills(admin: Admin, studentId: string): Promise<Bill[]> {
  const rows = check(await admin.from("installments")
    .select("id, enrollment_id, period_month, due_date, amount_due_dh, enrollment:enrollments(id, start_month, end_month, monthly_amount_dh), payments(id, amount_dh, voided_at, notes)")
    .eq("student_id", studentId)) as unknown as Row[];
  return rows.map((row) => ({
    ...row, paid: (row.payments as Row[]).filter((pay) => !pay.voided_at).reduce((sum, pay) => sum + pay.amount_dh, 0), receipts: row.payments.length,
  })) as Bill[];
}

/**
 * Compte sur un autre mois l'argent déjà donné. Les paiements et les reçus ne changent pas : seul leur mois change.
 * « free » : le mois quitté n'est pas dû (il est venu à la fin du mois et paie pour le suivant).
 */
export async function moveStudentMonth(admin: Admin, input: { actorId: string; studentId: string; from: string; to: string; free: boolean }): Promise<string | null> {
  const { studentId, from, to, free } = input;
  if (from === to) return null;
  const [all, student, day, working] = await Promise.all([
    bills(admin, studentId),
    admin.from("students").select("enrolled_on").eq("id", studentId).maybeSingle().then((r) => check(r) as Row | null),
    dueDay(admin), getWorkingMonth(),
  ]);
  const source = all.filter((row) => row.period_month === from);
  const target = all.filter((row) => row.period_month === to);
  if (source.length === 0) return "ما كاين والو فهاد الشهر.";
  const others = target.filter((row) => !source.some((item) => item.enrollment_id === row.enrollment_id));
  // Une matière ajoutée : seul l'argent donné bouge, le reste du mois quitté reste à payer.
  const moving = others.length > 0 ? source.filter((row) => row.paid > 0) : source;
  if (moving.length === 0) return "ما كاينش فلوس نحولوها.";
  const twins = target.filter((row) => moving.some((item) => item.enrollment_id === row.enrollment_id));
  const given = moving.reduce((sum, row) => sum + row.paid, 0);
  const already = target.reduce((sum, row) => sum + row.paid, 0);
  if (twins.some((row) => row.paid > 0)) return "راه مخلّص هاد الشهر من قبل.";
  if (already > 0 && already + given > source.reduce((sum, row) => sum + row.enrollment.monthly_amount_dh, 0)) return "راه مخلّص هاد الشهر من قبل.";
  if (moving.some((row) => row.enrollment.end_month && row.enrollment.end_month < to)) return "المواد ديالو تبدلو، ما يمكنش نحولو لهاد الشهر.";

  const PARK = "2000-01-01";
  const ids = (rows: Bill[]) => rows.map((row) => row.id);
  const enrolled = String(student?.enrolled_on ?? "");
  const due = enrolled > dueDayOf(to, day) && enrolled <= monthEnd(to) ? enrolled : dueDayOf(to, day);
  if (twins.length > 0) check(await admin.from("installments").update({ period_month: PARK }).in("id", ids(twins)));
  const moved = await admin.from("installments").update({ period_month: to, due_date: due }).in("id", ids(moving));
  if (moved.error) {
    if (twins.length > 0) await admin.from("installments").update({ period_month: to }).in("id", ids(twins));
    throw new Error(moved.error.message);
  }
  const owed = to < from || !free;
  const starts = [...new Set((others.length > 0 ? source : moving).map((row) => row.enrollment_id))];
  if (to < from) {
    check(await admin.from("enrollments").update({ start_month: to }).in("id", starts).gt("start_month", to));
    // Les autres matières du même lot ne sont pas facturées une deuxième fois sur ce mois.
    const extra = starts.filter((id) => !moving.some((row) => row.enrollment_id === id));
    if (extra.length > 0) check(await admin.from("installment_skips").upsert(extra.map((id) => ({ enrollment_id: id, period_month: to, created_by: input.actorId })), { onConflict: "enrollment_id,period_month", ignoreDuplicates: true }));
    await joinFrom(admin, studentId, to);
  } else if (free) {
    check(await admin.from("enrollments").update({ start_month: to }).in("id", starts).eq("start_month", from));
  }
  for (const row of twins) {
    if (owed || row.receipts > 0) check(await admin.from("installments").update({ period_month: from, due_date: dueDayOf(from, day) }).eq("id", row.id));
    else check(await admin.from("installments").delete().eq("id", row.id));
  }
  if (owed && from <= working) await billMonth(admin, studentId, from);
  check(await admin.from("audit_log").insert({
    actor_id: input.actorId, action: "billing_month_moved", entity: "students", entity_id: studentId, details: { from, to, amount_dh: given },
  }));
  return null;
}

/** L'administrateur a choisi le mois de cet élève : on ne le redemande plus. */
export async function markMonthChosen(admin: Admin, actorId: string, studentId: string, month: string) {
  check(await admin.from("audit_log").insert({ actor_id: actorId, action: "billing_month_chosen", entity: "students", entity_id: studentId, details: { month } }));
}

/** Le jour où l'élève doit revenir payer un mois. Le mois est créé s'il ne l'est pas encore. */
export async function setDueDate(admin: Admin, studentId: string, month: string, date: string): Promise<string | null> {
  if (await billMonth(admin, studentId, month) === 0) return "ما عندو حتى مادة فهاد الشهر.";
  const open = (await bills(admin, studentId)).filter((row) => row.period_month === month && row.amount_due_dh > row.paid);
  if (open.length === 0) return "راه مخلّص هاد الشهر من قبل.";
  check(await admin.from("installments").update({ due_date: date }).in("id", open.map((row) => row.id)));
  return null;
}

/** Après un changement de matières : les mois suivants déjà créés suivent les nouvelles matières. */
export async function followSubjects(admin: Admin, studentId: string, from: string) {
  const old = (await bills(admin, studentId)).filter((row) => row.period_month >= from && !covers(row.enrollment, row.period_month));
  for (const month of [...new Set(old.map((row) => row.period_month))].sort()) {
    const rows = old.filter((row) => row.period_month === month);
    const empty = rows.filter((row) => row.receipts === 0);
    if (empty.length > 0) check(await admin.from("installments").delete().in("id", empty.map((row) => row.id)));
    for (const pay of rows.flatMap((row) => row.payments).filter((row) => !row.voided_at)) {
      check(await admin.from("payments").update({ notes: withRest(pay.notes) }).eq("id", pay.id));
    }
    await billMonth(admin, studentId, month, rows[0].due_date);
  }
}

