"use server";

import { clearRefCache, getDoubleStudents, getMonthReview, getPlans } from "@/lib/data";
import { addCombo } from "@/lib/combos";
import { comboKey, missingCombos } from "@/lib/domain/combos";
import { timingSafeEqual } from "node:crypto";
import { canBeFree } from "@/lib/domain/class-slots";
import { defaultNextDue, dueDayOf, isPayKind, keepsRest, payNote, proposedAmount, readPayNote, type PayKind } from "@/lib/domain/pay-kind";
import { billMonth, dueDay, followSubjects, getWorkingMonth, joinFrom, markMonthChosen, monthChoices, moveStudentMonth, nextToStart, openMonth, setDueDate } from "@/lib/billing-months";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRoles, requireUser } from "@/lib/auth";
import { currentMonth, expenseDay, formatMonth, monthEnd, pastOrToday, shiftMonth, todayInCasablanca } from "@/lib/dates";
import { monthBalance, splitAmount } from "@/lib/domain/pay-status";
import { resolveSubjectPricing, type PricingPlan } from "@/lib/domain/pricing";
import { homeFor } from "@/lib/roles";
import { validateMoroccanPhone, validateTeacherName } from "@/lib/domain/teachers";
import { dbMessage, formatDh } from "@/lib/format";
import type { ActionState } from "@/lib/result";
import { one } from "@/lib/result";
import { placeInSlot } from "@/lib/class-slots";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { serviceKey } from "@/lib/supabase/env";
import { enterCentre } from "@/lib/centres";
import { readLogin } from "@/lib/domain/centres";
import { notifyDashboard } from "@/lib/live";

function sameSecret(input: string, expected: string) {
  const left = Buffer.from(input);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

const loginCredentials = z.object({
  email: z.string().trim().email("كتب إيميل صحيح."),
  password: z.string().min(1, "كتب كلمة السر."),
});

const misses = new Map<string, { count: number; until: number }>();
/** Rend un message d'erreur, ou null si la personne est entrée. Dix essais ratés bloquent l'adresse dix minutes. */
async function tryCentre(email: string, password: string): Promise<string | null> {
  const key = email.toLowerCase();
  const now = Date.now();
  const miss = misses.get(key);
  const open = miss && miss.until > now ? miss : undefined;
  if (open && open.count >= 10) return "بزاف ديال المحاولات. عاود من بعد 10 دقايق.";
  try {
    if (await enterCentre(email, password)) {
      misses.delete(key);
      return null;
    }
  } catch (error) {
    console.error("Entrée centre :", error instanceof Error ? error.message : error);
    return "وقع مشكل. عاود.";
  }
  if (misses.size > 500) misses.clear();
  misses.set(key, { count: (open?.count ?? 0) + 1, until: now + 600_000 });
  await new Promise((resolve) => setTimeout(resolve, 700));
  return "الإيميل ولا كلمة السر غالطين.";
}

const newAccountCredentials = z.object({
  email: z.string().trim().email("كتب إيميل صحيح."),
  password: z.string().min(8, "كلمة السر خاصها 8 حروف على الأقل."),
});

export async function login(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = loginCredentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  // Compte d'un autre centre : aucune session Excellence n'est créée.
  if (readLogin(parsed.data.email)) {
    const problem = await tryCentre(parsed.data.email, parsed.data.password);
    if (problem) return { error: problem };
    redirect("/centre");
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "الإيميل ولا كلمة السر غالطين." };
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const { data: profile } = await supabase
    .from("profiles")
    .select("active, role")
    .eq("id", userId ?? "")
    .maybeSingle();
  if (!profile?.active) {
    await supabase.auth.signOut();
    return { error: "هاد الحساب ما عندوش الحق. سول المدير." };
  }
  redirect(profile.role === "kiosk" || profile.role === "viewer" ? homeFor(profile.role) : "/");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function setupAdmin(_state: ActionState, formData: FormData): Promise<ActionState> {
  if (process.env.ALLOW_BOOTSTRAP === "false") {
    return { error: "تصاوب أول مدير واقف." };
  }
  const expected = process.env.BOOTSTRAP_SECRET ?? "";
  if (expected.length < 12) return { error: "BOOTSTRAP_SECRET خاصو 12 حرف على الأقل." };
  const secret = String(formData.get("secret") ?? "");
  if (!sameSecret(secret, expected)) return { error: "كلمة سر البداية غالطة." };
  const parsed = newAccountCredentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const name = String(formData.get("full_name") ?? "").trim();
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (name.length < 3) return { error: "كتب سمية المدير." };
  if (!serviceKey()) return { error: "الساروت السري ديال Supabase ناقص." };

  const admin = createAdminClient();
  const { count } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .eq("active", true);
  if ((count ?? 0) > 0) return { error: "كاين مدير من قبل." };

  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
  });
  if (error || !data.user) return { error: error?.message ?? "الحساب ما تصاوبش." };
  const { error: profileError } = await admin.from("profiles").insert({
    id: data.user.id,
    full_name: name,
    role: "admin",
    active: true,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: profileError.message };
  }
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword(parsed.data);
  if (signInError) redirect("/login");
  redirect("/");
}

async function savePhoto(studentId: string, formData: FormData, previousPath: string | null) {
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > 5 * 1024 * 1024) return "التصويرة كبيرة بزاف (كثر من 5 Mo).";
  const name = file.name.toLowerCase();
  const ext =
    file.type === "image/png" || name.endsWith(".png")
      ? "png"
      : file.type === "image/webp" || name.endsWith(".webp")
        ? "webp"
        : file.type === "image/jpeg" || file.type === "image/jpg" || name.endsWith(".jpg") || name.endsWith(".jpeg")
          ? "jpg"
          : null;
  if (!ext) return "ختار تصويرة JPEG ولا PNG ولا WebP.";
  const contentType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const path = `${studentId}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error } = await supabase.storage.from("student-photos").upload(path, bytes, {
    contentType,
    upsert: false,
  });
  if (error) return "التصويرة ما تسجلاتش.";
  const { error: pathError } = await supabase.rpc("set_photo_path", {
    p_student_id: studentId,
    p_path: path,
  });
  if (pathError) return dbMessage(pathError);
  if (previousPath) await supabase.storage.from("student-photos").remove([previousPath]);
  return null;
}

/** Groupe d'horaire choisi ou changé sur la fiche de l'élève. */
export async function saveStudentSlot(studentId: string, slotId: string): Promise<ActionState> {
  const { profile } = await requireRoles(["admin", "secretary"]);
  if (!UUID_RE.test(studentId)) return { error: "ما لقيناش التلميذ." };
  const result = await placeInSlot(createAdminClient(), studentId, slotId, profile.id);
  if (result.ok) {
    revalidatePath(`/eleves/${studentId}`);
    revalidatePath("/absences");
  }
  return result;
}

export async function createStudent(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const planIds = formData.getAll("plan_id").map(String).filter(Boolean);
  const groupIds = formData.getAll("group_id").map(String).filter(Boolean);
  const free = formData.get("free") === "1";
  if (free) {
    if (profile.role !== "admin") return { error: "غير الادمين يقدر يزيد تلميذ Gratuit." };
    const { data: chosen } = await supabase.from("plans").select("kind, level:levels(code), plan_subjects(subject:subjects(code))").in("id", planIds);
    const plan = (chosen ?? [])[0] as { kind?: string; level?: { code?: string }; plan_subjects?: { subject?: { code?: string } }[] } | undefined;
    if (planIds.length !== 1 || !plan || !canBeFree(plan.level?.code ?? "", (plan.plan_subjects ?? []).map((item) => item.subject?.code ?? ""))) {
      return { error: "Gratuit كاين غير فالمادة ديال السي البخاري، الثانية باك." };
    }
    if (groupIds.length === 0) return { error: "ما كاين حتى كروب ديال هاد المادة." };
    if (!formData.get("slot_id")) return { error: "ختار الكروب 1 ولا الكروب 2." };
  }
  // L'administrateur choisit le mois : la base facture ce mois en entier, sans règle selon le jour.
  const enrolledOn = pastOrToday(formData.get("enrolled_on"));
  const month = String(formData.get("month") ?? "") || `${enrolledOn.slice(0, 7)}-01`;
  if (!monthChoices(await getWorkingMonth()).includes(month)) return { error: "ختار شهر صحيح." };
  const payNowToo = !free && formData.get("pay") === "1";
  const payment = payNowToo ? readPayment(formData) : null;
  if (payment && "error" in payment) return { error: payment.error };
  const { data, error } = await supabase.rpc("create_student", {
    p_first_name: String(formData.get("first_name") ?? ""),
    p_last_name: String(formData.get("last_name") ?? ""),
    p_level_id: String(formData.get("level_id") ?? ""),
    p_parent_name: String(formData.get("parent_name") ?? ""),
    p_parent_phone: String(formData.get("parent_phone") ?? ""),
    p_enrolled_on: month,
    p_notes: String(formData.get("notes") ?? ""),
    p_plan_ids: planIds,
  });
  if (error) return { error: dbMessage(error) };
  const studentId = String(one(data) ?? data ?? "");
  if (!studentId) return { error: "التلميذ ما تسجلش." };
  const base = createAdminClient();
  const day = dueDayOf(month, await dueDay(base));
  const dated = await Promise.all([
    base.from("students").update({ enrolled_on: enrolledOn }).eq("id", studentId),
    base.from("enrollments").update({ effective_on: enrolledOn }).eq("student_id", studentId),
    base.from("installments").update({ due_date: enrolledOn > day ? enrolledOn : day }).eq("student_id", studentId).eq("period_month", month),
  ]);
  if (dated.some((step) => step.error)) {
    await supabase.rpc("delete_student", { p_student_id: studentId });
    return { error: "التلميذ ما تسجلش. عاود." };
  }
  await markMonthChosen(base, profile.id, studentId, month);
  for (const groupId of groupIds) {
    const assigned = await supabase.rpc("assign_group", {
      p_student_id: studentId,
      p_group_id: groupId,
    });
    if (assigned.error) return { error: dbMessage(assigned.error), id: studentId };
  }
  const slotId = String(formData.get("slot_id") ?? "");
  // L'élève est déjà créé : si son groupe échoue, on ouvre sa fiche où il se choisit aussi.
  if (slotId) await placeInSlot(base, studentId, slotId, profile.id).catch(() => null);
  await joinFrom(base, studentId, month);
  if (free) {
    // Il reste dans la classe, sans inscription payante : aucune échéance, ni maintenant ni plus tard.
    const admin = base;
    const dues = await admin.from("installments").delete().eq("student_id", studentId);
    const plans = dues.error ? dues : await admin.from("enrollments").delete().eq("student_id", studentId);
    if (plans.error) {
      await supabase.rpc("delete_student", { p_student_id: studentId });
      return { error: "التلميذ ما تسجلش. عاود." };
    }
    await admin.from("audit_log").insert({ actor_id: profile.id, action: "student_free", entity: "students", entity_id: studentId, details: {} });
  }
  // « Seulement ce mois » : on retire les mois suivants créés automatiquement (du plus récent au plus ancien).
  const onlyMonth = formData.get("only_month") ? month : "";
  if (/^\d{4}-\d{2}-01$/.test(onlyMonth)) {
    const { data: later } = await supabase
      .from("installments")
      .select("period_month")
      .eq("student_id", studentId)
      .gt("period_month", onlyMonth);
    const months = [...new Set((later ?? []).map((row) => row.period_month as string))].sort().reverse();
    for (const month of months) {
      const removed = await supabase.rpc("remove_student_month", {
        p_student_id: studentId,
        p_month: month,
        p_with_payments: false,
      });
      // L'élève est déjà créé : on ne bloque pas le formulaire (sinon il serait inscrit deux fois).
      if (removed.error) redirect(`/eleves/${studentId}?mois=erreur`);
    }
  }
  const photoError = await savePhoto(studentId, formData, null);
  refreshPayments(studentId);
  if (payment && !("error" in payment)) {
    const paid = await collectMonth(supabase, { ...payment, studentId, month });
    refreshPayments(studentId);
    // L'élève est déjà créé : son paiement se refait depuis l'écran de paiement, sans l'inscrire deux fois.
    if (paid.error !== undefined) redirect(`/paiements?eleve=${studentId}&nouveau=1`);
  }
  if (photoError) redirect(`/eleves/${studentId}?photo=erreur`);
  redirect(`/eleves/${studentId}`);
}

export async function updateStudent(studentId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const { error } = await supabase.rpc("update_student", {
    p_student_id: studentId,
    p_first_name: String(formData.get("first_name") ?? ""),
    p_last_name: String(formData.get("last_name") ?? ""),
    p_parent_name: String(formData.get("parent_name") ?? ""),
    p_parent_phone: String(formData.get("parent_phone") ?? ""),
    p_notes: String(formData.get("notes") ?? ""),
    p_status: String(formData.get("status") ?? "active"),
  });
  if (error) return { error: dbMessage(error) };
  const currentPath = String(formData.get("photo_path") ?? "");
  const photoError = await savePhoto(studentId, formData, currentPath || null);
  revalidatePath(`/eleves/${studentId}`);
  revalidatePath("/eleves");
  revalidatePath("/groupes");
  if (photoError) return { error: photoError };
  return { ok: "تسجلات المعلومات." };
}

export async function updateStudentPhoto(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  if (!studentId) return { error: "ما لقيناش التلميذ." };
  const previousPath = String(formData.get("photo_path") ?? "") || null;
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "ختار تصويرة." };
  const photoError = await savePhoto(studentId, formData, previousPath);
  revalidatePath(`/eleves/${studentId}`);
  revalidatePath("/eleves");
  revalidatePath("/groupes");
  revalidatePath("/sans-photo");
  notifyDashboard();
  if (photoError) return { error: photoError };
  return { ok: "التصويرة تسجلات." };
}

/** Supprime la photo d'un élève (admin seulement) : fiche + fichier, avec trace dans l'historique. */
export async function removeStudentPhoto(studentId: string): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) return { error: "ما لقيناش التلميذ." };
  const { data: row } = await supabase.from("students").select("photo_path").eq("id", studentId).maybeSingle();
  const path = (row?.photo_path as string | null) ?? null;
  if (!path) return { ok: "هاد التلميذ ما عندوش تصويرة." };
  const { error } = await supabase.rpc("set_photo_path", { p_student_id: studentId, p_path: null });
  if (error) return { error: dbMessage(error) };
  await supabase.storage.from("student-photos").remove([path]);
  await supabase.rpc("admin_event", {
    p_action: "student_photo_removed",
    p_entity: "students",
    p_entity_id: studentId,
    p_details: { path },
  });
  revalidatePath(`/eleves/${studentId}`);
  revalidatePath("/eleves");
  revalidatePath("/eleves/espace");
  revalidatePath("/groupes");
  return { ok: "التصويرة تمسحات." };
}

export async function changeFormula(studentId: string, formData: FormData) {
  const { supabase, profile } = await requireUser();
  const mode = String(formData.get("mode") ?? "next_month");
  if (mode === "correct_unpaid_current" && profile.role !== "admin") {
    return { error: "ما عندكش الحق." };
  }
  if (profile.role === "associate") return { error: "ما عندكش الحق." };
  const { error } = await supabase.rpc("set_formula", {
    p_student_id: studentId,
    p_plan_ids: formData.getAll("plan_id").map(String).filter(Boolean),
    p_mode: mode,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath(`/eleves/${studentId}`);
  return { ok: mode === "next_month" ? "العرض الجديد غيبدا الشهر الجاي." : "تصحح عرض هاد الشهر." };
}

export async function applyStudentReduction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  const enrollmentId = String(formData.get("enrollment_id") ?? "");
  const reduction = Math.max(0, Math.round(Number(formData.get("reduction_dh") ?? 0)));
  if (!studentId || !enrollmentId) return { error: "ما لقيناش التلميذ ولا العرض." };
  if (!Number.isFinite(reduction)) return { error: "ريدكسيون غالطة." };

  const { error } = await supabase.rpc("apply_student_reduction", {
    p_student_id: studentId,
    p_enrollment_id: enrollmentId,
    p_reduction_dh: reduction,
  });
  if (error) return { error: dbMessage(error) };

  revalidatePath(`/eleves/${studentId}`);
  revalidatePath("/eleves");
  revalidatePath("/paiements");
  revalidatePath("/retards");
  revalidatePath("/partis");
  revalidatePath("/");
  notifyDashboard();
  return {
    ok: reduction > 0
      ? `تسجلات ريدكسيون ديال ${reduction} درهم.`
      : "ريدكسيون تحيدات.",
  };
}

function distributeAmounts(planIds: string[], priceById: Map<string, number>, total: number): number[] {
  const catalogSum = planIds.reduce((sum, id) => sum + (priceById.get(id) ?? 0), 0);
  let remaining = total;
  return planIds.map((id, idx) => {
    if (idx === planIds.length - 1) return Math.max(1, remaining);
    const share = Math.max(1, Math.round(((priceById.get(id) ?? 0) / Math.max(catalogSum, 1)) * total));
    remaining -= share;
    return share;
  });
}

function isMissingRpc(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || /Could not find the function/i.test(error.message ?? "");
}

export async function applyStudentSubjectChange(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "").trim();
  const kind = String(formData.get("kind") ?? "").trim() as "add" | "remove" | "change";
  const subjectId = String(formData.get("subject_id") ?? "").trim();
  // « بدّل » : la matière mise par erreur, remplacée par subjectId en une seule opération.
  const oldSubjectId = kind === "change" ? String(formData.get("old_subject_id") ?? "").trim() : "";
  const removedSubjectId = kind === "remove" ? subjectId : oldSubjectId || null;
  const groupId = String(formData.get("group_id") ?? "").trim() || null;
  const rawMonth = String(formData.get("effective_month") ?? "").trim();
  const collectPayment = formData.get("collect_payment") === "1";
  const rawMethod = String(formData.get("payment_method") ?? "cash").trim();
  const paymentMethod: "cash" | "transfer" | "check" =
    rawMethod === "transfer" || rawMethod === "check" ? rawMethod : "cash";
  const refundOverpayment = formData.get("refund_overpayment") === "1";
  const rawIdempotencyKey = String(formData.get("idempotency_key") ?? "").trim();
  const idempotencyKey =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawIdempotencyKey)
      ? rawIdempotencyKey
      : crypto.randomUUID();

  if (!studentId || !subjectId || !["add", "remove", "change"].includes(kind) || (kind === "change" && !oldSubjectId)) {
    return { error: "المعلومات غالطة." };
  }
  const monthMatch = rawMonth.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (!monthMatch) return { error: "ختار شهر صحيح." };
  const effectiveMonth = `${monthMatch[1]}-${monthMatch[2]}-01`;
  const currMonth = currentMonth();
  if (effectiveMonth < currMonth) {
    return { error: "ما يمكنش تختار شهر فات." };
  }
  if (kind === "change" && effectiveMonth !== currMonth) return { error: "تبديل المادة كيكون غير فهاد الشهر." };

  // Pas de demi-mois au centre : le 14 envoyé à la base veut toujours dire « mois entier ».
  const today = todayInCasablanca();
  const effectiveOn = `${currMonth.slice(0, 8)}14`;
  const usesDateRule = kind === "add" && effectiveMonth === currMonth;

  const admin = createAdminClient();

  // Double-click / retry protection: if this exact payment key was already recorded, return cleanly
  if (collectPayment) {
    const { data: existingPay } = await admin
      .from("payments")
      .select("id, receipt_number, amount_dh")
      .eq("idempotency_key", idempotencyKey)
      .is("voided_at", null)
      .maybeSingle();
    if (existingPay) {
      return {
        ok: `هادشي مسجل من قبل (الوصل ${existingPay.receipt_number}).`,
      };
    }
  }
  const [{ data: student }, { data: enrollments }, { data: settings }] = await Promise.all([
    admin.from("students").select("id, level_id, status").eq("id", studentId).maybeSingle(),
    admin
      .from("enrollments")
      .select("id, plan_id, monthly_amount_dh, start_month, end_month, created_at, plan:plans(id, name, kind, price_dh, plan_subjects(subject:subjects(id, code, name)))")
      .eq("student_id", studentId)
      .order("created_at", { ascending: true }),
    admin.from("app_settings").select("due_day").eq("id", 1).maybeSingle(),
  ]);

  if (!student || student.status !== "active") {
    return { error: "ما لقيناش التلميذ ولا خرج من Centre." };
  }

  const { data: rawPlans } = await admin
    .from("plans")
    .select("id, name, kind, price_dh, plan_subjects(subject:subjects(id, code, name))")
    .eq("level_id", student.level_id)
    .eq("active", true);

  const levelPlans: PricingPlan[] = (rawPlans ?? []).map((p: Record<string, unknown>) => ({
    id: p.id as string,
    name: p.name as string,
    kind: p.kind as "subject" | "pack",
    price: Number(p.price_dh) || 0,
    subjects: ((p.plan_subjects as { subject?: { id: string; code: string; name: string } | null }[]) ?? [])
      .map((ps) => ps.subject)
      .filter((s): s is { id: string; code: string; name: string } => Boolean(s)),
  }));

  type EnrRow = {
    id: string;
    plan_id: string;
    monthly_amount_dh: number;
    start_month: string;
    end_month: string | null;
    created_at: string;
    plan: {
      id: string;
      name: string;
      kind: "subject" | "pack";
      price_dh: number;
      plan_subjects?: { subject?: { id: string; code: string; name: string } | null }[];
    } | null;
  };
  const allEnrollments = (enrollments ?? []) as unknown as EnrRow[];

  // Determine the active enrollment set at effectiveMonth (matching activeEnrollmentsForMonth)
  const covering = allEnrollments.filter(
    (e) => e.start_month <= effectiveMonth && (e.end_month == null || e.end_month >= effectiveMonth),
  );
  const rankEnd = (e: EnrRow) => e.end_month ?? "9999-12-01";
  const maxEnd = covering.reduce((max, e) => (rankEnd(e) > max ? rankEnd(e) : max), "");
  const bestEnd = maxEnd ? covering.filter((e) => rankEnd(e) === maxEnd) : [];
  const latestStart = bestEnd.reduce((max, e) => (e.start_month > max ? e.start_month : max), "");
  const effectiveEnrollments = latestStart
    ? bestEnd.filter((e) => e.start_month === latestStart)
    : [];

  const currentSubjectIds = [
    ...new Set(
      effectiveEnrollments.flatMap((e) =>
        (e.plan?.plan_subjects ?? []).map((ps) => ps.subject?.id).filter((id): id is string => Boolean(id)),
      ),
    ),
  ];

  if (kind === "change" && allEnrollments.some((e) => e.start_month > currMonth && (e.end_month == null || e.end_month >= e.start_month))) {
    return { error: "عندو تبديل ديال المواد مسجل للشهر الجاي. لغيه هو اللول، ومن بعد بدّل المادة." };
  }
  if (kind !== "remove" && currentSubjectIds.includes(subjectId)) {
    return { error: "التلميذ كيقرا هاد المادة من قبل." };
  }
  if (removedSubjectId && !currentSubjectIds.includes(removedSubjectId)) {
    return { error: "هاد المادة ما خداماش هاد الشهر." };
  }

  const nextSubjectIds =
    kind === "remove"
      ? currentSubjectIds.filter((id) => id !== subjectId)
      : [...currentSubjectIds.filter((id) => id !== removedSubjectId), subjectId];

  if (nextSubjectIds.length === 0) {
    return { error: "خاص التلميذ تبقى عندو مادة وحدة على الأقل." };
  }

  // Preserve current reduction if any
  const currentCatalog = effectiveEnrollments.reduce((sum, e) => sum + (Number(e.plan?.price_dh) || 0), 0);
  const currentDue = effectiveEnrollments.reduce((sum, e) => sum + Number(e.monthly_amount_dh || 0), 0);
  // « بدّل » : la nouvelle matière prend son vrai prix ; une ancienne réduction ne reste que si on le demande.
  const dropReduction = kind === "change" && formData.get("keep_reduction") !== "1";
  const currentReduction = dropReduction ? 0 : Math.max(0, currentCatalog - currentDue);

  const pricing = resolveSubjectPricing({
    levelPlans,
    subjectIds: nextSubjectIds,
    reductionDh: currentReduction,
  });
  if (!pricing) {
    return { error: "ما كاينش ثمن لهاد المواد مجموعين." };
  }

  const targetSubjectName =
    levelPlans.flatMap((p) => p.subjects).find((s) => s.id === subjectId)?.name ?? "المادة";

  // Il avait payé 10 jours ou une semaine : ce qui manquait à l'ancien prix n'est pas réclamé avec la nouvelle matière.
  const before = await loadMonth(supabase, studentId, effectiveMonth);
  const oldPrice = before.error === undefined ? Math.min(currentDue, before.items.reduce((sum, row) => sum + row.due, 0)) : 0;
  const forgiven = before.error === undefined && before.balance.paid > 0 && before.balance.remaining === 0 ? Math.max(0, oldPrice - before.balance.paid) : 0;

  // 1. Try atomic Postgres RPC first (when migration 20261210120000 is applied)
  const rpcResult = await supabase.rpc("apply_student_subject_change", {
    p_student_id: studentId,
    p_plan_ids: pricing.planIds,
    p_effective_month: effectiveMonth,
    p_monthly_total_dh: pricing.monthlyTotal,
    p_add_group_id: kind === "remove" ? null : groupId,
    p_remove_subject_id: removedSubjectId,
    p_change_kind: kind,
    p_subject_name: targetSubjectName,
    p_effective_on: usesDateRule ? effectiveOn : null,
  });
  if (!rpcResult.error) {
    if (usesDateRule) {
      await admin.from("installments").update({ due_date: today }).eq("student_id", studentId).eq("period_month", currMonth).eq("due_date", effectiveOn);
      await admin.from("enrollments").update({ effective_on: today }).eq("student_id", studentId).eq("effective_on", effectiveOn);
    }
    // Il commence le mois choisi et l'a déjà payé : l'ancienne formule s'arrête à ce mois, la nouvelle la remplace.
    const replaced = effectiveEnrollments.filter((row) => row.start_month >= effectiveMonth).map((row) => row.id);
    if (effectiveMonth > currMonth && replaced.length > 0) {
      const closed = await admin.from("enrollments").update({ end_month: effectiveMonth }).in("id", replaced);
      if (closed.error) return { error: dbMessage(closed.error) };
    }
    await followSubjects(admin, studentId, effectiveMonth > currMonth ? effectiveMonth : shiftMonth(currMonth, 1));
    // Un mois déjà ouvert au centre est facturé tout de suite avec les nouvelles matières.
    if (effectiveMonth > currMonth && effectiveMonth <= await getWorkingMonth()) await billMonth(admin, studentId, effectiveMonth);
  }
  const rpcInfo = (rpcResult.error ? null : one(rpcResult.data) ?? rpcResult.data) as {
    effective_month?: string;
    billing_rule?: "full" | "half" | "two_months";
    charged_now_dh?: number;
  } | null;
  // Après le 25, la nouvelle matière est facturée sur le mois suivant (qui couvre aussi la fin du mois).
  const collectMonth = rpcInfo?.effective_month ?? effectiveMonth;

  if (rpcResult.error && !isMissingRpc(rpcResult.error)) {
    return { error: dbMessage(rpcResult.error) };
  }

  if (isMissingRpc(rpcResult.error)) {
    // Fallback using service-role client (preserves all history, payments & receipts)
    const priceById = new Map(levelPlans.map((p) => [p.id, p.price]));
    const amounts = distributeAmounts(pricing.planIds, priceById, pricing.monthlyTotal);
    const prevMonth = shiftMonth(effectiveMonth, -1);
    const dueDay = Number(settings?.due_day ?? 5);
    const [yy, mm] = effectiveMonth.split("-").map(Number);
    const dueDate = `${yy}-${String(mm).padStart(2, "0")}-${String(dueDay).padStart(2, "0")}`;

    if (effectiveMonth > currMonth) {
      // Scheduled future change
      const futureIds = allEnrollments.filter((e) => e.start_month >= effectiveMonth).map((e) => e.id);
      if (futureIds.length > 0) {
        const { data: futureInsts } = await admin
          .from("installments")
          .select("id, enrollment_id, payments(id)")
          .in("enrollment_id", futureIds);
        const lockedFutureEnrIds = new Set<string>();
        const deletableInsts: string[] = [];
        for (const inst of (futureInsts ?? []) as { id: string; enrollment_id: string; payments?: { id: string }[] }[]) {
          if ((inst.payments ?? []).length > 0) {
            lockedFutureEnrIds.add(inst.enrollment_id);
          } else {
            deletableInsts.push(inst.id);
          }
        }
        if (deletableInsts.length > 0) {
          await admin.from("installments").delete().in("id", deletableInsts);
        }
        const deletableFutureEnrIds = futureIds.filter((id) => !lockedFutureEnrIds.has(id));
        if (deletableFutureEnrIds.length > 0) {
          await admin.from("enrollments").delete().in("id", deletableFutureEnrIds);
        }
      }

      const toClose = allEnrollments.filter(
        (e) => e.start_month < effectiveMonth && (e.end_month == null || e.end_month >= effectiveMonth),
      );
      for (const e of toClose) {
        const endM = e.start_month > prevMonth ? e.start_month : prevMonth;
        await admin.from("enrollments").update({ end_month: endM }).eq("id", e.id);
      }

      const { error: insErr } = await admin.from("enrollments").insert(
        pricing.planIds.map((planId, idx) => ({
          student_id: studentId,
          plan_id: planId,
          monthly_amount_dh: amounts[idx],
          start_month: effectiveMonth,
          created_by: profile.id,
        })),
      );
      if (insErr) return { error: dbMessage(insErr) };
    } else {
      // Current month change
      const { data: currInsts } = await admin
        .from("installments")
        .select("id, enrollment_id, amount_due_dh, payments(amount_dh, voided_at)")
        .eq("student_id", studentId)
        .eq("period_month", currMonth);

      type InstRow = {
        id: string;
        enrollment_id: string;
        amount_due_dh: number;
        payments?: { amount_dh: number; voided_at: string | null }[];
      };
      const instList = (currInsts ?? []) as InstRow[];
      const paidInsts = instList.filter((i) => (i.payments ?? []).some((p) => !p.voided_at));
      const referencedInsts = instList.filter((i) => (i.payments ?? []).length > 0);
      const deletableInsts = instList.filter((i) => (i.payments ?? []).length === 0);
      const totalPaid = instList.reduce(
        (sum, i) =>
          sum +
          (i.payments ?? [])
            .filter((p) => !p.voided_at)
            .reduce((s, p) => s + Number(p.amount_dh || 0), 0),
        0,
      );

      if (deletableInsts.length > 0) {
        await admin
          .from("installments")
          .delete()
          .in("id", deletableInsts.map((i) => i.id));
      }

      // Close or remove prior enrollments for current month and drop redundant unpaid future scheduled changes
      const futureIds = allEnrollments.filter((e) => e.start_month > currMonth).map((e) => e.id);
      if (futureIds.length > 0) {
        const { data: futureInsts } = await admin
          .from("installments")
          .select("id, enrollment_id, payments(id)")
          .in("enrollment_id", futureIds);
        const lockedFutureEnrIds = new Set<string>();
        const deletableFutureInsts: string[] = [];
        for (const inst of (futureInsts ?? []) as {
          id: string;
          enrollment_id: string;
          payments?: { id: string }[];
        }[]) {
          if ((inst.payments ?? []).length > 0) {
            lockedFutureEnrIds.add(inst.enrollment_id);
          } else {
            deletableFutureInsts.push(inst.id);
          }
        }
        if (deletableFutureInsts.length > 0) {
          await admin.from("installments").delete().in("id", deletableFutureInsts);
        }
        const deletableFutureEnrIds = futureIds.filter((id) => !lockedFutureEnrIds.has(id));
        if (deletableFutureEnrIds.length > 0) {
          await admin.from("enrollments").delete().in("id", deletableFutureEnrIds);
        }
      }

      const activeThisMonth = allEnrollments.filter(
        (e) => e.start_month <= currMonth && (e.end_month == null || e.end_month >= currMonth),
      );
      const lockedEnrIds = new Set(referencedInsts.map((i) => i.enrollment_id));

      for (const e of activeThisMonth) {
        if (e.start_month < currMonth) {
          const { error: uErr } = await admin
            .from("enrollments")
            .update({ end_month: prevMonth })
            .eq("id", e.id);
          if (uErr) return { error: dbMessage(uErr) };
        } else if (!lockedEnrIds.has(e.id)) {
          // Only delete if this enrollment has no installments referenced by any payment (valid or voided)
          const { data: enrInsts } = await admin
            .from("installments")
            .select("id, payments(id)")
            .eq("enrollment_id", e.id);
          const hasAnyPayment = (enrInsts ?? []).some((i: { payments?: { id: string }[] }) => (i.payments ?? []).length > 0);
          if (hasAnyPayment) {
            const { error: uErr } = await admin
              .from("enrollments")
              .update({ end_month: currMonth })
              .eq("id", e.id);
            if (uErr) return { error: dbMessage(uErr) };
          } else {
            const { error: dErr } = await admin.from("enrollments").delete().eq("id", e.id);
            if (dErr) return { error: dbMessage(dErr) };
          }
        } else {
          const { error: uErr } = await admin
            .from("enrollments")
            .update({ end_month: currMonth })
            .eq("id", e.id);
          if (uErr) return { error: dbMessage(uErr) };
        }
      }

      if (totalPaid === 0) {
        const { data: insertedEnrs, error: insErr } = await admin
          .from("enrollments")
          .insert(
            pricing.planIds.map((planId, idx) => ({
              student_id: studentId,
              plan_id: planId,
              monthly_amount_dh: amounts[idx],
              start_month: currMonth,
              created_by: profile.id,
            })),
          )
          .select("id, monthly_amount_dh");
        if (insErr) return { error: dbMessage(insErr) };

        if (insertedEnrs?.length) {
          const { error: instErr } = await admin.from("installments").insert(
            insertedEnrs.map((e: { id: string; monthly_amount_dh: number }) => ({
              enrollment_id: e.id,
              student_id: studentId,
              period_month: currMonth,
              due_date: dueDate,
              amount_due_dh: e.monthly_amount_dh,
            })),
          );
          if (instErr) return { error: dbMessage(instErr) };
        }
      } else {
        // Always apply the new enrollment starting THIS month (currMonth) so the active formula
        // and monthly due immediately reflect the change while keeping existing paid installments/receipts.
        const alreadyBilled = paidInsts.reduce((sum, i) => sum + Number(i.amount_due_dh || 0), 0);

        const { data: insertedEnrs, error: insErr } = await admin
          .from("enrollments")
          .insert(
            pricing.planIds.map((planId, idx) => ({
              student_id: studentId,
              plan_id: planId,
              monthly_amount_dh: amounts[idx],
              start_month: currMonth,
              created_by: profile.id,
            })),
          )
          .select("id, monthly_amount_dh");
        if (insErr) return { error: dbMessage(insErr) };

        const delta = Math.max(0, pricing.monthlyTotal - totalPaid);
        if (delta > 0 && insertedEnrs?.length) {
          // Create ONE single adjustment installment for the exact added amount (e.g. +150 DH)
          // rather than splitting across existing already-paid subjects.
          const targetEnr = insertedEnrs[insertedEnrs.length - 1] as { id: string };
          const { error: instErr } = await admin.from("installments").insert({
            enrollment_id: targetEnr.id,
            student_id: studentId,
            period_month: currMonth,
            due_date: dueDate,
            amount_due_dh: delta,
          });
          if (instErr) return { error: dbMessage(instErr) };
        }
      }

      // Sync group membership immediately for current month
      if (kind !== "remove" && groupId) {
        const { data: grp } = await admin
          .from("groups")
          .select("id, subject_id")
          .eq("id", groupId)
          .maybeSingle();
        if (grp) {
          const { data: existingGm } = await admin
            .from("group_members")
            .select("id, group_id, group:groups(subject_id)")
            .eq("student_id", studentId)
            .is("left_on", null);
          const sameSubjectOther = (existingGm ?? []).filter(
            (m: { group_id: string; group?: { subject_id?: string } | { subject_id?: string }[] | null }) => {
              const g = Array.isArray(m.group) ? m.group[0] : m.group;
              return g?.subject_id === grp.subject_id && m.group_id !== groupId;
            },
          );
          for (const m of sameSubjectOther) {
            await admin.from("group_members").update({ left_on: todayInCasablanca() }).eq("id", m.id);
          }
          const alreadyIn = (existingGm ?? []).some((m: { group_id: string }) => m.group_id === groupId);
          if (!alreadyIn) {
            await admin.from("group_members").insert({
              student_id: studentId,
              group_id: groupId,
              joined_on: todayInCasablanca(),
            });
          }
        }
      }
      if (removedSubjectId) {
        const { data: existingGm } = await admin
          .from("group_members")
          .select("id, group:groups(subject_id)")
          .eq("student_id", studentId)
          .is("left_on", null);
        for (const m of existingGm ?? []) {
          const g = Array.isArray(m.group) ? m.group[0] : m.group;
          if ((g as { subject_id?: string } | null)?.subject_id === removedSubjectId) {
            await admin.from("group_members").update({ left_on: todayInCasablanca() }).eq("id", m.id);
          }
        }
      }
    }

    await admin.from("audit_log").insert({
      actor_id: profile.id,
      action: "student_subject_change",
      entity: "students",
      entity_id: studentId,
      details: {
        kind,
        subject_id: subjectId,
        subject_name: targetSubjectName,
        effective_month: effectiveMonth,
        old_due_dh: currentDue,
        new_due_dh: pricing.monthlyTotal,
        plan_ids: pricing.planIds,
        group_id: groupId,
      },
    });
  }

  // 2. If requested, collect the full remaining balance for effectiveMonth in the same operation
  const recordedReceipts: string[] = [];
  let collectedNow = 0;

  if (collectPayment) {
    const dueDay = Number(settings?.due_day ?? 5);
    const [yy, mm] = collectMonth.split("-").map(Number);
    const dueDate = `${yy}-${String(mm).padStart(2, "0")}-${String(dueDay).padStart(2, "0")}`;

    // For a future month, ensure installments exist for the newly created enrollments at collectMonth
    if (collectMonth > currMonth) {
      const { data: effEnrs } = await admin
        .from("enrollments")
        .select("id, monthly_amount_dh")
        .eq("student_id", studentId)
        .eq("start_month", collectMonth);

      const { data: existingEffInsts } = await admin
        .from("installments")
        .select("id, enrollment_id")
        .eq("student_id", studentId)
        .eq("period_month", collectMonth);

      const coveredEnrIds = new Set(
        (existingEffInsts ?? []).map((i: { enrollment_id: string }) => i.enrollment_id),
      );
      const missingEnrs = (effEnrs ?? []).filter(
        (e: { id: string }) => !coveredEnrIds.has(e.id),
      );

      if (missingEnrs.length > 0) {
        const { error: instCreateErr } = await admin.from("installments").insert(
          missingEnrs.map((e: { id: string; monthly_amount_dh: number }) => ({
            enrollment_id: e.id,
            student_id: studentId,
            period_month: collectMonth,
            due_date: dueDate,
            amount_due_dh: Number(e.monthly_amount_dh || 0),
          })),
        );
        if (instCreateErr) return { error: dbMessage(instCreateErr) };
      }
    }

    // Load ONLY installments belonging to active (non-closed) enrollments for collectMonth,
    // and cap total collected amount to the exact remaining delta (newDue - totalAlreadyPaid)
    // so old closed/voided installments are NEVER re-collected.
    const [activeEnrsRes, allMonthInstsRes] = await Promise.all([
      admin
        .from("enrollments")
        .select("id, monthly_amount_dh, start_month, end_month")
        .eq("student_id", studentId)
        .lte("start_month", collectMonth)
        .or(`end_month.is.null,end_month.gt.${collectMonth}`),
      admin
        .from("installments")
        .select("id, enrollment_id, amount_due_dh, payments(amount_dh, voided_at)")
        .eq("student_id", studentId)
        .eq("period_month", collectMonth)
        .order("created_at", { ascending: true }),
    ]);

    if (allMonthInstsRes.error) return { error: dbMessage(allMonthInstsRes.error) };

    const activeEnrList = (activeEnrsRes.data ?? []) as { id: string; monthly_amount_dh: number }[];
    const activeEnrIds = new Set(activeEnrList.map((e) => e.id));
    const activeMonthlyDue = activeEnrList.reduce((s, e) => s + Number(e.monthly_amount_dh || 0), 0);

    const allMonthInsts = (allMonthInstsRes.data ?? []) as {
      id: string;
      enrollment_id: string;
      amount_due_dh: number;
      payments?: { amount_dh: number; voided_at: string | null }[];
    }[];

    const alreadyPaidForMonth = allMonthInsts.reduce(
      (sum, inst) =>
        sum +
        (inst.payments ?? [])
          .filter((p) => !p.voided_at)
          .reduce((s, p) => s + Number(p.amount_dh || 0), 0),
      0,
    );

    // Montant réellement facturé pour le mois (règle 100 % / 50 % déjà appliquée en base),
    // moins ce qui est déjà payé : on n'encaisse jamais deux fois.
    const billedForMonth = allMonthInsts.reduce((sum, inst) => sum + Number(inst.amount_due_dh || 0), 0);
    let remainingToCollect = Math.max(0, Math.min(activeMonthlyDue, billedForMonth) - alreadyPaidForMonth - forgiven);
    if (kind === "add" && rpcInfo?.billing_rule === "two_months") {
      // Après le 25 : on encaisse seulement le tarif de la matière ajoutée (les autres matières
      // du mois suivant restent dues à leur échéance normale).
      remainingToCollect = Math.min(remainingToCollect, Math.max(0, Number(rpcInfo.charged_now_dh ?? 0)));
    }
    const targetInsts = [
      ...allMonthInsts.filter((inst) => activeEnrIds.has(inst.enrollment_id)),
      ...allMonthInsts.filter((inst) => !activeEnrIds.has(inst.enrollment_id)),
    ];

    const paidOn = todayInCasablanca();
    let payIdx = 0;

    for (const inst of targetInsts) {
      if (remainingToCollect <= 0) break;
      const alreadyPaidOnInst = (inst.payments ?? [])
        .filter((p) => !p.voided_at)
        .reduce((s, p) => s + Number(p.amount_dh || 0), 0);
      const openAmt = Math.min(
        remainingToCollect,
        Math.max(0, Number(inst.amount_due_dh || 0) - alreadyPaidOnInst),
      );
      if (openAmt <= 0) continue;
      remainingToCollect -= openAmt;

      const keyForInst =
        payIdx === 0
          ? idempotencyKey
          : `${idempotencyKey.slice(0, 35)}${((parseInt(idempotencyKey.slice(35), 16) + payIdx) % 16).toString(16)}`;
      payIdx += 1;

      const { data: payRow, error: payErr } = await supabase.rpc("record_payment", {
        p_installment_id: inst.id,
        p_amount: openAmt,
        p_method: paymentMethod,
        p_paid_on: safePaidOn(paidOn),
        p_notes:
          kind === "add"
            ? `Ajout de ${targetSubjectName}`
            : `Ajustement après retrait de ${targetSubjectName}`,
        p_idempotency_key: keyForInst,
      });
      if (payErr) return { error: dbMessage(payErr) };

      const rec = one(payRow) as { receipt_number?: string; amount_dh?: number } | null;
      if (rec?.receipt_number) recordedReceipts.push(rec.receipt_number);
      collectedNow += openAmt;
    }
  }

  // 3. When removing a subject creates an overpayment on effectiveMonth, reverse the excess in cash
  // via the official void_payment RPC so center collections decrease by the exact removed amount.
  let refundedNow = 0;
  if (kind !== "add" && refundOverpayment) {
    const [activeEnrsRes, monthInstsRes] = await Promise.all([
      admin
        .from("enrollments")
        .select("id, monthly_amount_dh, start_month, end_month")
        .eq("student_id", studentId)
        .lte("start_month", effectiveMonth)
        .or(`end_month.is.null,end_month.gt.${effectiveMonth}`),
      admin
        .from("installments")
        .select("id, enrollment_id, payments(id, amount_dh, method, paid_on, voided_at, created_at)")
        .eq("student_id", studentId)
        .eq("period_month", effectiveMonth),
    ]);

    const activeEnrList = (activeEnrsRes.data ?? []) as { id: string; monthly_amount_dh: number }[];
    const activeMonthlyDue = activeEnrList.reduce((s, e) => s + Number(e.monthly_amount_dh || 0), 0);

    type ValidPay = {
      id: string;
      amount_dh: number;
      method: "cash" | "transfer" | "check";
      paid_on: string;
      created_at: string;
    };
    const validPayments: ValidPay[] = [];
    for (const inst of (monthInstsRes.data ?? []) as {
      id: string;
      payments?: {
        id: string;
        amount_dh: number;
        method: "cash" | "transfer" | "check";
        paid_on: string;
        voided_at: string | null;
        created_at: string;
      }[];
    }[]) {
      for (const p of inst.payments ?? []) {
        if (!p.voided_at) {
          validPayments.push({
            id: p.id,
            amount_dh: Number(p.amount_dh || 0),
            method: p.method || "cash",
            paid_on: p.paid_on,
            created_at: p.created_at,
          });
        }
      }
    }
    validPayments.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const totalPaidForMonth = validPayments.reduce((s, p) => s + p.amount_dh, 0);
    const excess = Math.max(0, totalPaidForMonth - activeMonthlyDue);

    if (excess > 0) {
      const reason = `Retrait de ${targetSubjectName} (-${excess} DH)`;

      // Case A: Exact single payment match (most recent first, e.g. the 150 DH added earlier)
      const exactSingle = validPayments.find((p) => p.amount_dh === excess);
      let exactSet: ValidPay[] | null = exactSingle ? [exactSingle] : null;

      // Case B: Greedy subset of recent payments summing exactly to excess
      if (!exactSet) {
        let sum = 0;
        const picked: ValidPay[] = [];
        for (const p of validPayments) {
          if (sum + p.amount_dh <= excess) {
            picked.push(p);
            sum += p.amount_dh;
            if (sum === excess) break;
          }
        }
        if (sum === excess) exactSet = picked;
      }

      if (exactSet) {
        for (const p of exactSet) {
          const { error: vErr } = await supabase.rpc("void_payment", {
            p_payment_id: p.id,
            p_reason: reason,
          });
          if (vErr) return { error: dbMessage(vErr) };
          refundedNow += p.amount_dh;
        }
      } else {
        // Case C: Single larger payment (e.g. 450 DH paid at once, removing 150 DH -> void 450 & record 300)
        const donor = validPayments.find((p) => p.amount_dh > excess);
        const targetEnr = activeEnrList[0];
        if (donor && targetEnr) {
          const { error: vErr } = await supabase.rpc("void_payment", {
            p_payment_id: donor.id,
            p_reason: reason,
          });
          if (vErr) return { error: dbMessage(vErr) };

          const netAmount = donor.amount_dh - excess;
          const dueDay = Number(settings?.due_day ?? 5);
          const [yy, mm] = effectiveMonth.split("-").map(Number);
          const dueDate = `${yy}-${String(mm).padStart(2, "0")}-${String(dueDay).padStart(2, "0")}`;

          const { data: newInst, error: instErr } = await admin
            .from("installments")
            .insert({
              enrollment_id: targetEnr.id,
              student_id: studentId,
              period_month: effectiveMonth,
              due_date: dueDate,
              amount_due_dh: netAmount,
            })
            .select("id")
            .single();
          if (instErr || !newInst) return { error: instErr ? dbMessage(instErr) : "وقع مشكل فحساب الشهر." };

          const { error: pErr } = await supabase.rpc("record_payment", {
            p_installment_id: newInst.id,
            p_amount: netAmount,
            p_method: donor.method,
            p_paid_on: donor.paid_on,
            p_notes: `Solde maintenu après retrait de ${targetSubjectName}`,
            p_idempotency_key: crypto.randomUUID(),
          });
          if (pErr) return { error: dbMessage(pErr) };
          refundedNow += excess;
        }
      }
    }
  }

  revalidatePath(`/eleves/${studentId}`);
  revalidatePath(`/eleves/niveaux/${student.level_id}`);
  revalidatePath("/eleves");
  revalidatePath("/paiements");
  revalidatePath("/retards");
  revalidatePath("/partis");
  revalidatePath("/");
  notifyDashboard();

  const monthLabel = formatMonth(effectiveMonth);
  const capitalizedMonth = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
  const actionLabel = kind === "add" ? `${targetSubjectName} تزادت` : kind === "change" ? `المادة تبدلات، دابا كيقرا ${targetSubjectName}` : `${targetSubjectName} تحيدات`;

  if (collectPayment && collectedNow > 0) {
    const receiptSuffix =
      recordedReceipts.length > 0 ? ` · الوصل ${recordedReceipts[recordedReceipts.length - 1]}` : "";
    const covered =
      rpcInfo?.billing_rule === "two_months"
        ? ` · على ${formatMonth(effectiveMonth)} و${formatMonth(collectMonth)}`
        : "";
    return {
      ok: `${actionLabel} · خلّص ${formatDh(collectedNow)}${covered}${receiptSuffix}`,
    };
  }

  if (refundedNow > 0) {
    return {
      ok: `${actionLabel} · رجعنا ${formatDh(refundedNow)} · الثمن الجديد ${formatDh(pricing.monthlyTotal)} فالشهر.`,
    };
  }

  return {
    ok:
      rpcInfo?.billing_rule === "two_months"
        ? `${actionLabel} · كتتحسب من ${formatMonth(collectMonth)} (فيه حتى آخر ${monthLabel}) · ${formatDh(pricing.monthlyTotal)} فالشهر.`
        : effectiveMonth === currMonth
        ? `${actionLabel} من هاد الشهر · الثمن الجديد ${formatDh(pricing.monthlyTotal)} فالشهر.`
        : `${actionLabel} من ${monthLabel} · ${formatDh(pricing.monthlyTotal)} فالشهر.`,
  };
}

export async function cancelFutureStudentChange(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "").trim();
  const effectiveMonth = String(formData.get("effective_month") ?? "").trim();
  const currMonth = currentMonth();

  if (!studentId || !effectiveMonth || effectiveMonth <= currMonth) {
    return { error: "يمكن تلغي غير تبديل جاي." };
  }

  const rpcResult = await supabase.rpc("cancel_future_student_change", {
    p_student_id: studentId,
    p_effective_month: effectiveMonth,
  });

  if (rpcResult.error && !isMissingRpc(rpcResult.error)) {
    return { error: dbMessage(rpcResult.error) };
  }

  const admin = createAdminClient();
  const { data: student } = await admin.from("students").select("level_id").eq("id", studentId).maybeSingle();

  if (isMissingRpc(rpcResult.error)) {
    const prevMonth = shiftMonth(effectiveMonth, -1);
    const { data: futureEnrs } = await admin
      .from("enrollments")
      .select("id")
      .eq("student_id", studentId)
      .gte("start_month", effectiveMonth);
    const futureIds = (futureEnrs ?? []).map((e: { id: string }) => e.id);
    if (futureIds.length > 0) {
      const { data: futureInsts } = await admin
        .from("installments")
        .select("id, enrollment_id, payments(id)")
        .in("enrollment_id", futureIds);
      const lockedFutureEnrIds = new Set<string>();
      const deletable: string[] = [];
      for (const inst of (futureInsts ?? []) as { id: string; enrollment_id: string; payments?: { id: string }[] }[]) {
        if ((inst.payments ?? []).length > 0) {
          lockedFutureEnrIds.add(inst.enrollment_id);
        } else {
          deletable.push(inst.id);
        }
      }
      if (deletable.length > 0) {
        await admin.from("installments").delete().in("id", deletable);
      }
      const deletableFutureEnrIds = futureIds.filter((id) => !lockedFutureEnrIds.has(id));
      if (deletableFutureEnrIds.length > 0) {
        await admin.from("enrollments").delete().in("id", deletableFutureEnrIds);
      }
    }

    await admin
      .from("enrollments")
      .update({ end_month: null })
      .eq("student_id", studentId)
      .eq("end_month", prevMonth);

    await admin.from("audit_log").insert({
      actor_id: profile.id,
      action: "student_subject_change_cancelled",
      entity: "students",
      entity_id: studentId,
      details: { effective_month: effectiveMonth },
    });
  }

  revalidatePath(`/eleves/${studentId}`);
  if (student?.level_id) revalidatePath(`/eleves/niveaux/${student.level_id}`);
  revalidatePath("/eleves");
  return { ok: "التبديل تلغى." };
}

export async function assignGroup(formData: FormData) {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  const { error } = await supabase.rpc("assign_group", {
    p_student_id: studentId,
    p_group_id: String(formData.get("group_id") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath(`/eleves/${studentId}`);
  revalidatePath("/groupes");
  revalidatePath("/professeurs");
  notifyDashboard();
  return { ok: "التلميذ تزاد للكروب." };
}

export async function leaveGroup(formData: FormData) {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  const { error } = await supabase.rpc("leave_group", {
    p_student_id: studentId,
    p_group_id: String(formData.get("group_id") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath(`/eleves/${studentId}`);
  return { ok: "التلميذ تحيد من الكروب." };
}

const safePaidOn = (raw: string) => pastOrToday(raw);

type MonthRow = {
  id: string;
  due_date: string;
  amount_due_dh: number;
  enrollment: { id: string; monthly_amount_dh: number; start_month: string; end_month: string | null; plan: { price_dh: number } | null } | null;
  payments: { amount_dh: number; voided_at: string | null; paid_on: string; notes: string | null }[] | null;
};

/** Le mois d'un élève : ses échéances, ce qu'il a déjà donné, et le solde selon la règle unique de l'app. */
async function loadMonth(supabase: Supabase, studentId: string, month: string) {
  const [rows, plans] = await Promise.all([
    supabase.from("installments")
      .select("id, due_date, amount_due_dh, enrollment:enrollments(id, monthly_amount_dh, start_month, end_month, plan:plans(price_dh)), payments(amount_dh, voided_at, paid_on, notes)")
      .eq("student_id", studentId).eq("period_month", month).order("due_date"),
    supabase.from("enrollments").select("monthly_amount_dh, start_month, end_month").eq("student_id", studentId),
  ]);
  if (rows.error) return { error: dbMessage(rows.error) };
  if (plans.error) return { error: dbMessage(plans.error) };
  const items = (rows.data as unknown as MonthRow[]).map((row) => {
    const valid = (row.payments ?? []).filter((payment) => !payment.voided_at);
    return { ...row, due: row.amount_due_dh, paid: valid.reduce((sum, payment) => sum + payment.amount_dh, 0), dueDate: row.due_date, paidInMonth: valid.some((payment) => readPayNote(payment.notes)?.settles ?? payment.paid_on >= month) };
  });
  return { items, balance: monthBalance({ month, today: todayInCasablanca(), installments: items, enrollments: plans.data ?? [] }) };
}

/**
 * Écrit la réduction dans la base : le prix de l'élève devient ce qu'il a payé, pour ce mois et les suivants.
 * Un demi-mois (inscription après le 15) garde son prix normal pour la suite.
 */
async function storeReduction(supabase: Supabase, studentId: string, month: string) {
  if (month < currentMonth()) return null;
  const state = await loadMonth(supabase, studentId, month);
  if (state.error !== undefined) return state.error;
  for (const row of state.items) {
    const plan = row.enrollment;
    if (!plan?.plan || plan.end_month || row.paid <= 0 || row.paid >= row.due || row.due !== plan.monthly_amount_dh) continue;
    const { error } = await supabase.rpc("apply_student_reduction", {
      p_student_id: studentId,
      p_enrollment_id: plan.id,
      p_reduction_dh: Math.max(0, plan.plan.price_dh - row.paid),
    });
    if (error) return dbMessage(error);
  }
  return null;
}

function refreshPayments(studentId: string) {
  ["/", "/chouf", "/paiements", "/retards", "/partis", "/profs", "/absences", "/professeurs", "/bilans", `/eleves/${studentId}`].forEach((path) => revalidatePath(path));
  revalidatePath("/eleves", "layout");
  notifyDashboard();
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

type PaymentInput = { kind: PayKind; amount?: number; paidOn: string; method: string; notes: string; nextDue?: string; key: string };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Lit le paiement choisi à l'écran : type, montant, jour, et quand l'élève revient payer. */
function readPayment(formData: FormData): PaymentInput | { error: string } {
  const kind = String(formData.get("kind") ?? "mois");
  const amount = Number(formData.get("amount"));
  const method = String(formData.get("method") ?? "cash");
  const nextDue = String(formData.get("next_due") ?? "");
  const key = String(formData.get("idempotency_key") ?? "");
  if (!isPayKind(kind)) return { error: "ختار شنو خلّص." };
  if (!Number.isInteger(amount) || amount <= 0) return { error: "كتب شحال عطى." };
  if (!["cash", "transfer", "check"].includes(method)) return { error: "طريقة الخلاص غالطة." };
  if (nextDue && !DAY_RE.test(nextDue)) return { error: "النهار غالط." };
  if (!UUID_RE.test(key)) return { error: "عاود حل الصفحة." };
  return { kind, amount, method, nextDue: nextDue || undefined, key, paidOn: safePaidOn(String(formData.get("paid_on") ?? "")), notes: String(formData.get("notes") ?? "") };
}

/**
 * Encaisse un mois choisi par l'administrateur. « Mois » pour moins que le prix : c'est une réduction.
 * 10 jours, semaine et avance ne changent jamais le prix de l'élève.
 */
async function collectMonth(supabase: Supabase, input: PaymentInput & { studentId: string; month: string }) {
  const { studentId, month, kind } = input;
  const admin = createAdminClient();
  // Double clic : le même paiement n'est jamais compté deux fois.
  const { data: known } = await supabase.from("payments").select("id, amount_dh").eq("idempotency_key", input.key).maybeSingle();
  if (known) return { ids: [known.id as string], amount: known.amount_dh as number, reductionFailed: false };
  if (!monthChoices(await getWorkingMonth()).includes(month)) return { error: "ختار شهر صحيح." };
  const closed = await openMonth(admin, studentId, month);
  if (closed) return { error: closed };
  const state = await loadMonth(supabase, studentId, month);
  if (state.error !== undefined) return { error: state.error };
  const price = state.balance.remaining;
  const amount = input.amount ?? proposedAmount(kind, price);
  if (price <= 0) return { error: "هاد التلميذ خلّص هاد الشهر من قبل." };
  if (amount === null) return { error: "كتب شحال عطى." };
  if (amount > price) return { error: `الثمن ديالو هو ${formatDh(price)}. ما يمكنش تكتب كثر.` };

  const usual = defaultNextDue({ kind, month, paidOn: input.paidOn, dueDay: await dueDay(admin) });
  const nextDue = input.nextDue ?? usual;
  const rest = amount < price && keepsRest(kind, month, nextDue);
  const open = state.items.filter((row) => row.due > row.paid);
  const parts = splitAmount(amount, open.map((row) => row.due - row.paid));
  const ids: string[] = [];
  for (const [index, row] of open.entries()) {
    if (parts[index] <= 0) continue;
    const { data, error } = await supabase.rpc("record_payment", {
      p_installment_id: row.id,
      p_amount: parts[index],
      p_method: input.method,
      p_paid_on: input.paidOn,
      p_notes: payNote(kind, rest, input.notes),
      p_idempotency_key: ids.length > 0 ? crypto.randomUUID() : input.key,
    });
    if (error) return { error: dbMessage(error) };
    const id = (one(data) as { id?: string } | null)?.id;
    if (id) ids.push(id);
  }
  const failed = kind === "mois" && amount < price ? await storeReduction(supabase, studentId, month) : null;
  // Le reste de ce mois, ou le mois suivant : c'est à cette date qu'on le lui demandera.
  if (rest) await setDueDate(admin, studentId, month, nextDue);
  else if (input.nextDue && nextDue !== usual) await setDueDate(admin, studentId, shiftMonth(month, 1), nextDue);
  return { ids, amount, reductionFailed: Boolean(failed) };
}

export async function recordPayment(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  const month = String(formData.get("month") ?? "");
  if (!UUID_RE.test(studentId)) return { error: "ختار التلميذ." };
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { error: "الشهر غالط." };
  const payment = readPayment(formData);
  if ("error" in payment) return payment;
  const result = await collectMonth(supabase, { ...payment, studentId, month });
  if (result.error !== undefined) return { error: result.error };
  refreshPayments(studentId);
  redirect(`/paiements?mois=${month.slice(0, 7)}&recu=${result.ids[0] ?? ""}${result.reductionFailed ? "&avis=1" : ""}`);
}

export type PayNowResult = { error: string } | { ids: string[]; amount: number; month: string; warning?: string };

/** « خلّص » dans les listes et sur la fiche : tout ce que l'administrateur a choisi, sans quitter la page. */
export async function payChosen(formData: FormData): Promise<PayNowResult> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  const month = String(formData.get("month") ?? "");
  if (!UUID_RE.test(studentId) || !/^\d{4}-\d{2}-01$/.test(month)) return { error: "الشهر غالط." };
  const payment = readPayment(formData);
  if ("error" in payment) return payment;
  const result = await collectMonth(supabase, { ...payment, studentId, month });
  if (result.error !== undefined) return { error: result.error };
  refreshPayments(studentId);
  return { ids: result.ids, amount: result.amount, month, warning: result.reductionFailed ? "الريدكسيون ما تسجلاتش للشهر الجاي." : undefined };
}

/** Plusieurs élèves d'un coup (ceux qui ont leur photo) : le prix entier de leurs mois en retard. */
export async function payNow(input: { studentId: string; months: string[]; key: string }): Promise<PayNowResult> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const months = [...new Set(input.months)].sort();
  if (!input.studentId || months.length === 0 || !months.every((month) => /^\d{4}-\d{2}-01$/.test(month))) return { error: "الشهر غالط." };
  const ids: string[] = [];
  let amount = 0;
  for (const [index, month] of months.entries()) {
    const result = await collectMonth(supabase, {
      studentId: input.studentId, month, kind: "mois", paidOn: todayInCasablanca(), method: "cash", notes: "", key: index === 0 ? input.key : crypto.randomUUID(),
    });
    if (result.error !== undefined) {
      if (ids.length > 0) refreshPayments(input.studentId);
      return { error: ids.length > 0 ? `تسجل ${formatDh(amount)}، ومن بعد وقع مشكل: ${result.error}` : result.error };
    }
    ids.push(...result.ids);
    amount += result.amount;
  }
  refreshPayments(input.studentId);
  return { ids, amount, month: months[0] };
}

/** « بدا شهر … » : tout le centre passe au mois suivant, personne n'a encore payé. */
export async function startMonth(month: string): Promise<ActionState> {
  const { supabase, profile } = await requireRoles(["admin"]);
  if (nextToStart(await getWorkingMonth()) !== month) return { error: "هاد الشهر راه بدا من قبل. عاود حل الصفحة." };
  const { error } = await supabase.rpc("ensure_installments", { p_through: month });
  if (error) return { error: dbMessage(error) };
  const saved = await createAdminClient().from("audit_log").insert({ actor_id: profile.id, action: "month_started", entity: "months", details: { month } });
  if (saved.error) return { error: dbMessage(saved.error) };
  revalidatePath("/", "layout");
  notifyDashboard();
  return { ok: `بدا ${formatMonth(month)}.` };
}

/** L'administrateur change la date où l'élève revient payer. */
export async function changeNextDue(input: { studentId: string; month: string; date: string }): Promise<ActionState> {
  const { profile } = await requireRoles(["admin"]);
  const { studentId, month, date } = input;
  if (!UUID_RE.test(studentId) || !/^\d{4}-\d{2}-01$/.test(month) || !DAY_RE.test(date) || Number.isNaN(Date.parse(date))) return { error: "النهار غالط." };
  const admin = createAdminClient();
  const failed = await setDueDate(admin, studentId, month, date);
  if (failed) return { error: failed };
  await admin.from("audit_log").insert({ actor_id: profile.id, action: "next_due_changed", entity: "students", entity_id: studentId, details: { month, date } });
  refreshPayments(studentId);
  return { ok: "تسجل." };
}

/** L'administrateur change le mois où l'argent d'un élève est compté. */
export async function changePaidMonth(input: { studentId: string; from: string; to: string; free: boolean }): Promise<ActionState> {
  const { profile } = await requireRoles(["admin"]);
  const { studentId, from, to, free } = input;
  if (!UUID_RE.test(studentId) || !/^\d{4}-\d{2}-01$/.test(from) || !monthChoices(await getWorkingMonth()).includes(to)) return { error: "الشهر غالط." };
  const failed = await moveStudentMonth(createAdminClient(), { actorId: profile.id, studentId, from, to, free: Boolean(free) });
  if (failed) return { error: failed };
  refreshPayments(studentId);
  return { ok: `دابا محسوبة على ${formatMonth(to)}.` };
}

/** Carte « شكون دخل اليوم » : l'élève et son argent sont mis sur ce mois. */
export async function placeStudent(input: { studentId: string; from: string; to: string }): Promise<ActionState> {
  const { profile } = await requireRoles(["admin"]);
  const { studentId, from, to } = input;
  if (!UUID_RE.test(studentId) || !/^\d{4}-\d{2}-01$/.test(from) || !monthChoices(await getWorkingMonth()).includes(to)) return { error: "الشهر غالط." };
  const admin = createAdminClient();
  if (from !== to) {
    const { data } = await admin.from("students").select("enrolled_on").eq("id", studentId).maybeSingle();
    const enrolled = String(data?.enrolled_on ?? "");
    // Nouveau, ou venu en fin de mois : le mois quitté n'est pas dû. Un ancien élève le doit toujours.
    const free = to > from && (enrolled === todayInCasablanca() || (enrolled >= `${from.slice(0, 8)}20` && enrolled <= monthEnd(from)));
    const failed = await moveStudentMonth(admin, { actorId: profile.id, studentId, from, to, free });
    if (failed) return { error: failed };
    if (to < from) await billMonth(admin, studentId, from);
  }
  await markMonthChosen(admin, profile.id, studentId, to);
  refreshPayments(studentId);
  return { ok: `تسجل فشهر ${Number(to.slice(5, 7))}.` };
}

/** Page « فلوس آخر الشهر » : l'administrateur confirme le mois de chaque élève entré à la fin du mois. */
export async function confirmMonths(choices: { studentId: string; to: string }[]): Promise<{ done: string[]; errors: { studentId: string; error: string }[] }> {
  const { profile } = await requireRoles(["admin"]);
  const admin = createAdminClient();
  const waiting = new Map((await getMonthReview(admin)).map((row) => [row.id, row]));
  const done: string[] = [];
  const errors: { studentId: string; error: string }[] = [];
  for (const { studentId, to } of choices.slice(0, 20)) {
    const row = waiting.get(studentId);
    if (!row) continue;
    try {
      if (to !== row.month && !row.choices.includes(to)) throw new Error("الشهر غالط.");
      const failed = await moveStudentMonth(admin, { actorId: profile.id, studentId, from: row.month, to, free: true });
      if (failed) throw new Error(failed);
      await markMonthChosen(admin, profile.id, studentId, to);
      done.push(studentId);
    } catch (error) {
      errors.push({ studentId, error: error instanceof Error ? error.message : "وقع مشكل." });
    }
  }
  revalidatePath("/", "layout");
  notifyDashboard();
  return { done, errors };
}

/** « غلطت » juste après un clic : annule ce qui vient d'être encaissé (administrateur). */
export async function undoPayNow(studentId: string, ids: string[]): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  for (const id of ids.slice(0, 20)) {
    const { error } = await supabase.rpc("void_payment", { p_payment_id: id, p_reason: "كليك بالغلط" });
    if (error) return { error: dbMessage(error) };
  }
  refreshPayments(studentId);
  return { ok: "رجع" };
}

/** « خليه غير مرة وحدة » : annule les paiements des fiches en double et ferme celles qui sont encore ouvertes. */
export async function keepOneStudent(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const paidOn = String(formData.get("paid_on") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return { error: "النهار غالط." };
  // La liste est relue dans la base : on n'annule que ce qui est vraiment en double.
  const found = (await getDoubleStudents(supabase, `${paidOn.slice(0, 7)}-01`)).find((item) =>
    item.keepId === String(formData.get("keep_id") ?? "") && item.paidOn === paidOn && item.amount === Number(formData.get("amount")));
  if (!found) return { error: "هادشي تصلح من قبل. عاود حل الصفحة." };
  let failed: string | null = null;
  for (const extra of found.extras) {
    for (const id of extra.paymentIds) {
      const { error } = await supabase.rpc("void_payment", { p_payment_id: id, p_reason: "مقيد كثر من مرة" });
      if (error) failed = dbMessage(error);
    }
    if (extra.active && !failed) {
      const { error } = await supabase.rpc("archive_student", { p_student_id: extra.studentId, p_on: todayInCasablanca() });
      if (error) failed = dbMessage(error);
    }
    if (failed) break;
  }
  revalidatePath("/eleves", "layout");
  revalidatePath("/chouf");
  refreshPayments(found.keepId);
  return failed ? { error: failed } : { ok: `صافي، ${found.name} بقى مقيد غير مرة وحدة، ونقصو ${formatDh(found.extra)}.` };
}

/** Garde pour les mois suivants la réduction d'un élève qui a déjà payé moins que son prix. */
export async function fixReductionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  const error = await storeReduction(supabase, studentId, String(formData.get("month") ?? ""));
  if (error) return { error };
  refreshPayments(studentId);
  return { ok: "تسجلات" };
}

/** La réponse de la famille au téléphone, gardée dans la fiche de l'élève. */
export async function saveStudentNoteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireRoles(["admin", "secretary"]);
  const studentId = String(formData.get("student_id") ?? "");
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500);
  const { data, error } = await createAdminClient().from("students").update({ notes: notes || null }).eq("id", studentId).select("id");
  if (error || !data?.length) return { error: error ? dbMessage(error) : "ما لقيناش التلميذ." };
  revalidatePath("/partis");
  revalidatePath(`/eleves/${studentId}`);
  return { ok: "تسجل." };
}

export async function voidPayment(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("void_payment", {
    p_payment_id: String(formData.get("payment_id") ?? ""),
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/paiements");
  revalidatePath("/");
  notifyDashboard();
  revalidatePath("/eleves", "layout");
  revalidatePath("/retards");
  revalidatePath("/partis");
  revalidatePath("/profs");
  revalidatePath("/professeurs");
  return { ok: "الخلاص تلغى." };
}

export type TeacherActionState = ActionState & {
  teacher?: {
    id: string;
    full_name: string;
    phone: string | null;
    active: boolean;
  };
  archivedId?: string;
  deletedId?: string;
  reassignedGroupIds?: string[];
  replacementTeacher?: { id: string; full_name: string } | null;
};

export async function saveTeacher(_state: TeacherActionState, formData: FormData): Promise<TeacherActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const rawFull = String(formData.get("full_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const firstName = String(formData.get("first_name") ?? "").trim();

  const nameCheck = rawFull
    ? validateTeacherName(rawFull, "")
    : validateTeacherName(lastName, firstName);
  if (!nameCheck.ok || !nameCheck.fullName) {
    return { error: nameCheck.error ?? "كتب سمية الأستاذ." };
  }

  const phoneCheck = validateMoroccanPhone(String(formData.get("phone") ?? ""));
  if (!phoneCheck.ok) {
    return { error: phoneCheck.error ?? "النمرة غالطة." };
  }

  const id = String(formData.get("id") ?? "").trim();
  const payload = {
    full_name: nameCheck.fullName,
    phone: phoneCheck.formatted,
    active: formData.get("active") !== "off",
  };

  const { data, error } = id
    ? await supabase.from("teachers").update(payload).eq("id", id).select("id, full_name, phone, active").single()
    : await supabase.from("teachers").insert(payload).select("id, full_name, phone, active").single();

  if (error) return { error: dbMessage(error) };
  revalidatePath("/professeurs");
  revalidatePath("/enseignants");
  return {
    ok: id ? "تبدلات المعلومات." : "الأستاذ تزاد.",
    teacher: data as { id: string; full_name: string; phone: string | null; active: boolean },
  };
}

export async function removeOrArchiveTeacher(
  _state: TeacherActionState,
  formData: FormData,
): Promise<TeacherActionState> {
  const { supabase, profile } = await requireRoles(["admin"]);
  const teacherId = String(formData.get("teacher_id") ?? "").trim();
  const mode = String(formData.get("mode") ?? "archive").trim() as "archive" | "delete";
  const replacementId = String(formData.get("replacement_teacher_id") ?? "").trim() || null;

  if (!teacherId) return { error: "ما لقيناش الأستاذ." };
  if (replacementId && replacementId === teacherId) {
    return { error: "ختار أستاذ آخر فبلاصتو." };
  }

  const admin = createAdminClient();
  const [{ data: teacher }, { data: groups }, { count: payoutCount }] = await Promise.all([
    admin.from("teachers").select("id, full_name, active").eq("id", teacherId).maybeSingle(),
    admin.from("groups").select("id, active").eq("teacher_id", teacherId),
    admin.from("teacher_payouts").select("id", { count: "exact", head: true }).eq("teacher_id", teacherId),
  ]);

  if (!teacher) return { error: "ما لقيناش الأستاذ." };

  const allGroups = groups ?? [];
  const activeGroups = allGroups.filter((g: { active: boolean }) => g.active);
  const hasLinkedData = allGroups.length > 0 || (payoutCount ?? 0) > 0;

  if (mode === "delete") {
    if (hasLinkedData) {
      return {
        error:
          "هاد الأستاذ عندو كروبات ولا خلصات. كليكي «وقّف» باش يبقى كلشي محفوظ.",
      };
    }
    const { error: delErr } = await admin.from("teachers").delete().eq("id", teacherId);
    if (delErr) return { error: dbMessage(delErr) };
    await admin.from("audit_log").insert({
      actor_id: profile.id,
      action: "teacher_deleted",
      entity: "teachers",
      entity_id: teacherId,
      details: { full_name: teacher.full_name },
    });
    revalidatePath("/enseignants");
    revalidatePath("/professeurs");
    return { ok: `${teacher.full_name} تمسح نهائيا.`, deletedId: teacherId };
  }

  // Archive mode: reassign active groups if replacement provided (or unassign), then set active = false
  let replacementTeacher: { id: string; full_name: string } | null = null;
  if (replacementId) {
    const { data: rep } = await admin
      .from("teachers")
      .select("id, full_name, active")
      .eq("id", replacementId)
      .maybeSingle();
    if (!rep || !rep.active) return { error: "ما لقيناش الأستاذ اللي فبلاصتو." };
    replacementTeacher = { id: rep.id as string, full_name: rep.full_name as string };
  }

  const reassignedGroupIds = activeGroups.map((g: { id: string }) => g.id);
  if (reassignedGroupIds.length > 0) {
    const { error: grpErr } = await admin
      .from("groups")
      .update({ teacher_id: replacementId })
      .in("id", reassignedGroupIds);
    if (grpErr) return { error: dbMessage(grpErr) };
  }

  const { error: archErr } = await admin
    .from("teachers")
    .update({ active: false })
    .eq("id", teacherId);
  if (archErr) return { error: dbMessage(archErr) };

  await admin.from("audit_log").insert({
    actor_id: profile.id,
    action: "teacher_archived",
    entity: "teachers",
    entity_id: teacherId,
    details: {
      full_name: teacher.full_name,
      reassigned_groups: reassignedGroupIds.length,
      replacement_teacher_id: replacementId,
    },
  });

  revalidatePath("/enseignants");
  revalidatePath("/professeurs");
  return {
    ok: `${teacher.full_name} توقف.`,
    archivedId: teacherId,
    reassignedGroupIds,
    replacementTeacher,
  };
}

function plusTwoHours(start: string) {
  const [hour, minute] = start.split(":").map(Number);
  const total = (Number.isFinite(hour) ? hour : 18) * 60 + (Number.isFinite(minute) ? minute : 0) + 120;
  if (total >= 24 * 60) return "23:59";
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export async function saveGroup(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const payload = {
    name: String(formData.get("name") ?? "").trim(),
    level_id: String(formData.get("level_id") ?? ""),
    subject_id: String(formData.get("subject_id") ?? ""),
    teacher_id: String(formData.get("teacher_id") ?? "") || null,
    weekday: Number(formData.get("weekday") ?? 1),
    start_time: String(formData.get("start_time") ?? "18:00"),
    end_time: String(formData.get("end_time") ?? ""),
    active: formData.get("active") !== "off",
  };
  if (!payload.end_time) payload.end_time = plusTwoHours(payload.start_time);
  if (!payload.name) {
    const [{ data: level }, { data: subject }] = await Promise.all([
      supabase.from("levels").select("code").eq("id", payload.level_id).maybeSingle(),
      supabase.from("subjects").select("name").eq("id", payload.subject_id).maybeSingle(),
    ]);
    const day = ["", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"][payload.weekday] ?? "";
    payload.name = [level?.code, subject?.name, day].filter(Boolean).join(" · ");
  }
  if (payload.name.length < 2) return { error: "ختار المستوى والمادة." };
  const id = String(formData.get("id") ?? "");
  const { error } = id
    ? await supabase.from("groups").update(payload).eq("id", id)
    : await supabase.from("groups").insert(payload);
  if (error) return { error: dbMessage(error) };
  revalidatePath("/groupes");
  revalidatePath("/eleves");
  revalidatePath("/eleves/classes");
  return { ok: "الكروب تسجل." };
}

export async function recordPayout(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const rawMonth = String(formData.get("period_month") ?? "");
  const { error } = await supabase.rpc("record_payout", {
    p_teacher_id: String(formData.get("teacher_id") ?? ""),
    p_period_month: rawMonth.length === 7 ? `${rawMonth}-01` : rawMonth,
    p_amount: Number(formData.get("amount")),
    p_paid_on: String(formData.get("paid_on") ?? todayInCasablanca()),
    p_notes: String(formData.get("notes") ?? ""),
    p_idempotency_key: String(formData.get("idempotency_key") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/professeurs");
  revalidatePath("/");
  notifyDashboard();
  revalidatePath("/bilans");
  revalidatePath("/enseignants");
  revalidatePath("/caisse");
  return { ok: "الأستاذ تخلّص." };
}

export async function voidPayout(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("void_payout", {
    p_payout_id: String(formData.get("payout_id") ?? ""),
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/professeurs");
  return { ok: "الخلصة تلغات." };
}

export async function updatePlan(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("update_plan_price", {
    p_plan_id: String(formData.get("plan_id") ?? ""),
    p_price: Number(formData.get("price_dh")),
    p_active: formData.get("active") === "on",
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/parametres");
  clearRefCache();
  return { ok: "الثمن تسجل. الشهورة اللي فاتو ما كيتبدلوش." };
}

export async function createPlan(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("create_plan", {
    p_level_id: String(formData.get("level_id") ?? ""),
    p_name: String(formData.get("name") ?? ""),
    p_kind: String(formData.get("kind") ?? "subject"),
    p_price: Number(formData.get("price_dh")),
    p_subject_ids: formData.getAll("subject_id").map(String).filter(Boolean),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/parametres");
  clearRefCache();
  return { ok: "العرض تزاد." };
}

/** Une combinaison sans prix (trois matières) : l'administrateur écrit le sien, une seule fois. */
export async function saveCombo(levelId: string, subjectIds: string[], price: number): Promise<ActionState> {
  const { supabase, profile } = await requireRoles(["admin"]);
  if (!Number.isInteger(price) || price <= 0 || price > 99_999) return { error: "كتب الثمن بالدرهم." };
  if (!Array.isArray(subjectIds)) return { error: "هاد العرض ما كاينش." };
  clearRefCache();
  const combo = missingCombos(await getPlans(supabase, String(levelId))).find((item) => comboKey(item.subjectIds) === comboKey(subjectIds.map(String)));
  if (!combo) return { error: "هاد العرض كاين ديجا. عاود حمّل الصفحة." };
  const id = await addCombo(String(levelId), combo, price, profile.id).catch((error) => {
    console.error("Combinaison :", error instanceof Error ? error.message : error);
    return null;
  });
  clearRefCache();
  if (!id) return { error: "ما تسجلش. عاود." };
  revalidatePath("/tarifs");
  revalidatePath("/eleves/nouveau");
  return { ok: "الثمن تسجل." };
}

export async function createSubject(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("create_subject", {
    p_code: String(formData.get("code") ?? ""),
    p_name: String(formData.get("name") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/parametres");
  return { ok: "المادة تزادت." };
}

export async function saveShareRule(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const configured = formData.get("configured") === "on";
  const { error } = await supabase.rpc("save_share_rule", {
    p_level_id: String(formData.get("level_id") ?? ""),
    p_subject_id: String(formData.get("subject_id") ?? ""),
    p_amount: configured ? Number(formData.get("amount_dh")) : null,
    p_configured: configured,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/parametres");
  revalidatePath("/professeurs");
  return { ok: "حصة الأستاذ تسجلات." };
}

export async function saveSettings(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("save_settings", {
    p_due_day: Number(formData.get("due_day")),
    p_policy: String(formData.get("share_policy") ?? "on_full_payment"),
    p_whatsapp: String(formData.get("whatsapp") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/parametres");
  return { ok: "الإعدادات تسجلو. الشهورة المفتوحة كيبقاو بالتاريخ ديالهم." };
}

const inviteSchema = z.object({
  email: z.string().trim().email("كتب إيميل صحيح."),
  password: z.string().min(8, "كلمة السر خاصها 8 حروف على الأقل."),
  full_name: z.string().trim().min(3, "كتب السمية."),
  role: z.enum(["admin", "secretary", "associate", "absences", "kiosk", "viewer"]),
});

export async function inviteMember(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const parsed = inviteSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    full_name: formData.get("full_name"),
    role: formData.get("role"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
  });
  if (error || !data.user) return { error: error?.message ?? "ما قدرناش نصاوبو الحساب." };
  const { error: profileError } = await admin.from("profiles").insert({
    id: data.user.id,
    full_name: parsed.data.full_name,
    role: parsed.data.role,
    active: true,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: profileError.message };
  }
  await supabase.rpc("admin_event", {
    p_action: "member_invited",
    p_entity: "profiles",
    p_entity_id: data.user.id,
    p_details: { role: parsed.data.role },
  });
  revalidatePath("/equipe");
  return { ok: `تصاوب حساب ${parsed.data.full_name}. عطيه كلمة السر بيناتكم.` };
}

export async function setMemberActive(formData: FormData) {
  const { supabase, profile } = await requireRoles(["admin"]);
  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";
  if (id === profile.id && !active) return { error: "ما يمكنش توقف الحساب ديالك." };
  const { error } = await supabase.from("profiles").update({ active }).eq("id", id);
  if (error) return { error: dbMessage(error) };
  const admin = createAdminClient();
  await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  revalidatePath("/equipe");
  return { ok: active ? "الحساب رجع خدام." : "الحساب توقف." };
}

export async function changeFormulaAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await changeFormula(String(formData.get("student_id") ?? ""), formData)) ?? {};
}

export async function applyStudentReductionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return applyStudentReduction(_state, formData);
}

export async function assignGroupAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await assignGroup(formData)) ?? {};
}

export async function leaveGroupAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await leaveGroup(formData)) ?? {};
}

export async function voidPaymentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await voidPayment(formData)) ?? {};
}

export async function updatePlanAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await updatePlan(formData)) ?? {};
}

export async function createPlanAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await createPlan(formData)) ?? {};
}

export async function createSubjectAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await createSubject(formData)) ?? {};
}

export async function saveShareRuleAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await saveShareRule(formData)) ?? {};
}

export async function saveSettingsAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await saveSettings(formData)) ?? {};
}

export async function setMemberActiveAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await setMemberActive(formData)) ?? {};
}

export async function voidPayoutAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await voidPayout(formData)) ?? {};
}

export async function resetMemberPassword(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requireRoles(["admin"]);
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "كلمة السر خاصها 8 حروف على الأقل." };
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(String(formData.get("id") ?? ""), { password });
  if (error) return { error: error.message };
  return { ok: "كلمة السر تبدلات." };
}

async function saveExpenseAttachment(supabase: Awaited<ReturnType<typeof createClient>>, expenseId: string, file: File | null) {
  if (!file || file.size === 0) return null;
  if (file.size > 5 * 1024 * 1024) throw new Error("الورقة كبيرة بزاف (كثر من 5 Mo).");
  const ext = file.name.toLowerCase().endsWith(".png")
    ? "png"
    : file.name.toLowerCase().endsWith(".webp")
      ? "webp"
      : file.name.toLowerCase().endsWith(".pdf")
        ? "pdf"
        : "jpg";
  const path = `${expenseId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("expense-receipts").upload(path, file, {
    contentType: file.type || undefined,
    upsert: false,
  });
  if (error) throw new Error(error.message);
  const { error: setError } = await supabase.rpc("set_expense_attachment", { p_id: expenseId, p_path: path });
  if (setError) throw new Error(dbMessage(setError));
  return path;
}

type CreatedExpensePayload = {
  id: string;
  label: string;
  categoryId: string;
  amountDue: number;
  periodMonth: string;
  dueDate: string;
  notes: string | null;
};

type CreatedExpensePaymentPayload = {
  id: string;
  expenseId: string;
  amount: number;
  paidOn: string;
  method: string;
  notes: string | null;
};

export type ExpenseActionState = ActionState & {
  expense?: CreatedExpensePayload;
  payment?: CreatedExpensePaymentPayload;
};

const recentExpenseKeys = new Map<string, { expiresAt: number; result: ExpenseActionState }>();

export async function createCenterExpense(_state: ExpenseActionState, formData: FormData): Promise<ExpenseActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const label = String(formData.get("label") ?? "").trim();
  const categoryId = String(formData.get("category_id") ?? "");
  const amount = Number(formData.get("amount_due_dh"));
  const dueDate = expenseDay(formData.get("due_date"));
  if (!dueDate) return { error: "شوف النهار: ختار اليوم ولا نهار فات." };
  const periodMonth = dueDate.slice(0, 7) + "-01";
  const notes = String(formData.get("notes") ?? "");
  const idempotencyKey = String(formData.get("idempotency_key") ?? "").trim();

  if (idempotencyKey) {
    const now = Date.now();
    for (const [k, entry] of recentExpenseKeys) {
      if (entry.expiresAt <= now) recentExpenseKeys.delete(k);
    }
    const existing = recentExpenseKeys.get(idempotencyKey);
    if (existing) return existing.result;
  }

  if (label.length < 2) return { error: "كتب شنو هو المصروف." };
  if (!categoryId) return { error: "ختار النوع." };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "المبلغ غالط." };

  const roundedAmount = Math.round(amount);
  const { data, error } = await supabase.rpc("create_center_expense", {
    p_label: label,
    p_category_id: categoryId,
    p_amount_due: roundedAmount,
    p_period_month: periodMonth,
    p_due_date: dueDate,
    p_notes: notes,
  });
  if (error) return { error: dbMessage(error) };

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  const createdId = String(row?.id ?? "");

  let recordedPayment: ExpenseActionState["payment"];
  if (createdId) {
    const { data: payData, error: payErr } = await supabase.rpc("record_expense_payment", {
      p_expense_id: createdId,
      p_amount: roundedAmount,
      p_paid_on: dueDate,
      p_method: "cash",
      p_notes: notes,
      p_idempotency_key: crypto.randomUUID(),
    });
    if (payErr) return { error: dbMessage(payErr) };
    const payRow = (Array.isArray(payData) ? payData[0] : payData) as Record<string, unknown> | null;
    recordedPayment = {
      id: String(payRow?.id ?? crypto.randomUUID()),
      expenseId: createdId,
      amount: Number(payRow?.amount_dh ?? roundedAmount),
      paidOn: String(payRow?.paid_on ?? dueDate),
      method: String(payRow?.method ?? "cash"),
      notes: (payRow?.notes as string | null) ?? (notes.trim() || null),
    };
  }

  try {
    if (createdId) {
      await saveExpenseAttachment(supabase, createdId, formData.get("attachment") as File | null);
    }
  } catch (attachmentError) {
    revalidatePath("/charges");
    revalidatePath("/");
    notifyDashboard();
    return {
      error:
        attachmentError instanceof Error
          ? `المصروف تزاد، ولكن الورقة ما تقبلاتش: ${attachmentError.message}`
          : "المصروف تزاد، ولكن الورقة ما تسجلاتش.",
    };
  }

  const result: ExpenseActionState = {
    ok: "المصروف تزاد وتخلّص.",
    expense: createdId
      ? {
          id: createdId,
          label: String(row?.label ?? label),
          categoryId: String(row?.category_id ?? categoryId),
          amountDue: Number(row?.amount_due_dh ?? roundedAmount),
          periodMonth: String(row?.period_month ?? periodMonth),
          dueDate: String(row?.due_date ?? dueDate),
          notes: (row?.notes as string | null) ?? (notes.trim() || null),
        }
      : undefined,
    payment: recordedPayment,
  };

  if (idempotencyKey) {
    recentExpenseKeys.set(idempotencyKey, { expiresAt: Date.now() + 60_000, result });
  }

  revalidatePath("/charges");
  revalidatePath("/bilans");
  revalidatePath("/");
  notifyDashboard();
  return result;
}

/**
 * Modifie une charge. Si elle était entièrement payée et que le montant ou la date change,
 * l'ancien règlement est annulé (gardé dans l'historique) et un nouveau est saisi au nouveau montant
 * et à la nouvelle date, pour que « خرجو » suive la charge.
 */
export async function updateCenterExpense(_state: ExpenseActionState, formData: FormData): Promise<ExpenseActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const id = String(formData.get("expense_id") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const categoryId = String(formData.get("category_id") ?? "");
  const amount = Math.round(Number(formData.get("amount_due_dh")));
  const dueDate = expenseDay(formData.get("due_date"));
  if (!dueDate) return { error: "شوف النهار: ختار اليوم ولا نهار فات." };

  if (label.length < 2) return { error: "كتب شنو هو المصروف." };
  if (!categoryId) return { error: "ختار النوع." };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "المبلغ غالط." };

  const { data: current, error: readError } = await supabase
    .from("center_expenses")
    .select("amount_due_dh, due_date, period_month, notes")
    .eq("id", id)
    .is("voided_at", null)
    .maybeSingle();
  if (readError) return { error: dbMessage(readError) };
  if (!current) return { error: "ما لقيناش المصروف." };

  const { data: payRows, error: payReadError } = await supabase
    .from("expense_payments")
    .select("id, amount_dh, paid_on, method, notes")
    .eq("expense_id", id)
    .is("voided_at", null);
  if (payReadError) return { error: dbMessage(payReadError) };
  const payments = (payRows ?? []) as { id: string; amount_dh: number; paid_on: string; method: string; notes: string | null }[];
  const paid = payments.reduce((sum, p) => sum + p.amount_dh, 0);
  const fullyPaid = paid > 0 && paid >= current.amount_due_dh;
  const dateChanged = dueDate !== current.due_date;
  const movePayment = fullyPaid && (amount !== current.amount_due_dh || dateChanged);
  const newPaidOn = !dateChanged && payments.length === 1 ? payments[0].paid_on : dueDate;
  const periodMonth = dateChanged ? `${dueDate.slice(0, 7)}-01` : current.period_month;
  const method = payments[0]?.method ?? "cash";
  const reason = "Modification de la charge";

  if (movePayment) {
    for (const p of payments) {
      const { error } = await supabase.rpc("void_expense_payment", { p_payment_id: p.id, p_reason: reason });
      if (error) return { error: dbMessage(error) };
    }
  }

  const { data: updated, error } = await supabase.rpc("update_center_expense", {
    p_id: id,
    p_label: label,
    p_category_id: categoryId,
    p_amount_due: amount,
    p_period_month: periodMonth,
    p_due_date: dueDate,
    p_notes: current.notes ?? "",
  });
  if (error) {
    if (movePayment) {
      for (const p of payments) {
        await supabase.rpc("record_expense_payment", {
          p_expense_id: id,
          p_amount: p.amount_dh,
          p_paid_on: p.paid_on,
          p_method: p.method,
          p_notes: p.notes ?? "",
          p_idempotency_key: crypto.randomUUID(),
        });
      }
    }
    return { error: dbMessage(error) };
  }

  let payment: ExpenseActionState["payment"];
  if (movePayment) {
    const { data: payData, error: payError } = await supabase.rpc("record_expense_payment", {
      p_expense_id: id,
      p_amount: amount,
      p_paid_on: newPaidOn,
      p_method: method,
      p_notes: reason,
      p_idempotency_key: crypto.randomUUID(),
    });
    if (payError) return { error: `المصروف تبدل، ولكن الخلاص ما تسجلش: ${dbMessage(payError)}` };
    const payRow = (Array.isArray(payData) ? payData[0] : payData) as Record<string, unknown> | null;
    payment = {
      id: String(payRow?.id ?? crypto.randomUUID()),
      expenseId: id,
      amount: Number(payRow?.amount_dh ?? amount),
      paidOn: String(payRow?.paid_on ?? newPaidOn),
      method: String(payRow?.method ?? method),
      notes: (payRow?.notes as string | null) ?? reason,
    };
  }

  const row = (Array.isArray(updated) ? updated[0] : updated) as Record<string, unknown> | null;
  revalidatePath("/charges");
  revalidatePath("/bilans");
  revalidatePath("/");
  notifyDashboard();
  return {
    ok: "المصروف تبدل.",
    expense: {
      id,
      label: String(row?.label ?? label),
      categoryId: String(row?.category_id ?? categoryId),
      amountDue: Number(row?.amount_due_dh ?? amount),
      periodMonth: String(row?.period_month ?? periodMonth),
      dueDate: String(row?.due_date ?? dueDate),
      notes: (row?.notes as string | null) ?? current.notes,
    },
    payment,
  };
}

export async function voidCenterExpense(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const expenseId = String(formData.get("expense_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || "Annulation de la charge";

  // Void any active payments on this expense first so Charges payées decreases immediately
  const { data: activePayments } = await supabase
    .from("expense_payments")
    .select("id")
    .eq("expense_id", expenseId)
    .is("voided_at", null);

  for (const p of (activePayments ?? []) as { id: string }[]) {
    const { error: vpErr } = await supabase.rpc("void_expense_payment", {
      p_payment_id: p.id,
      p_reason: reason,
    });
    if (vpErr) return { error: dbMessage(vpErr) };
  }

  const { error } = await supabase.rpc("void_center_expense", {
    p_id: expenseId,
    p_reason: reason,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/charges");
  revalidatePath("/bilans");
  revalidatePath("/");
  notifyDashboard();
  return { ok: "المصروف تلغى." };
}

export async function recordExpensePayment(_state: ExpenseActionState, formData: FormData): Promise<ExpenseActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const amount = Number(formData.get("amount"));
  const expenseId = String(formData.get("expense_id") ?? "");
  const paidOn = pastOrToday(formData.get("paid_on"));
  const method = String(formData.get("method") ?? "cash");
  const notes = String(formData.get("notes") ?? "");
  if (!Number.isFinite(amount) || amount <= 0) return { error: "المبلغ غالط." };
  const roundedAmount = Math.round(amount);
  const { data, error } = await supabase.rpc("record_expense_payment", {
    p_expense_id: expenseId,
    p_amount: roundedAmount,
    p_paid_on: paidOn,
    p_method: method,
    p_notes: notes,
    p_idempotency_key: String(formData.get("idempotency_key") ?? crypto.randomUUID()),
  });
  if (error) return { error: dbMessage(error) };
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  revalidatePath("/charges");
  revalidatePath("/bilans");
  revalidatePath("/");
  notifyDashboard();
  return {
    ok: "الخلاص تسجل.",
    payment: {
      id: String(row?.id ?? crypto.randomUUID()),
      expenseId,
      amount: Number(row?.amount_dh ?? roundedAmount),
      paidOn: String(row?.paid_on ?? paidOn),
      method: String(row?.method ?? method),
      notes: (row?.notes as string | null) ?? (notes.trim() || null),
    },
  };
}

export async function voidExpensePayment(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("void_expense_payment", {
    p_payment_id: String(formData.get("payment_id") ?? ""),
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/charges");
  revalidatePath("/bilans");
  revalidatePath("/");
  notifyDashboard();
  return { ok: "الخلاص تلغى." };
}

export async function createExpenseCategory(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("create_expense_category", {
    p_code: String(formData.get("code") ?? ""),
    p_name: String(formData.get("name") ?? ""),
    p_sort_order: Number(formData.get("sort_order") ?? 100),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/charges");
  return { ok: "النوع تزاد." };
}

// ---------------------------------------------------------------------------
// Absences (rôle Absences, secrétariat, direction)
// ---------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function toggleAbsence(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, profile } = await requireRoles(["admin", "secretary", "absences"]);
  const groupId = String(formData.get("group_id") ?? "");
  const studentId = String(formData.get("student_id") ?? "");
  const sessionDate = String(formData.get("session_date") ?? "");
  const absent = formData.get("absent") === "1";
  if (!UUID_RE.test(groupId) || !UUID_RE.test(studentId) || !DATE_RE.test(sessionDate)) {
    return { error: "الحصة ناقصة." };
  }

  if (absent) {
    const { error } = await supabase.from("absences").upsert(
      {
        group_id: groupId,
        student_id: studentId,
        session_date: sessionDate,
        created_by: profile.id,
      },
      { onConflict: "session_date,student_id,group_id", ignoreDuplicates: true },
    );
    if (error) return { error: dbMessage(error) };
  } else {
    const { data, error } = await supabase
      .from("absences")
      .delete()
      .eq("group_id", groupId)
      .eq("student_id", studentId)
      .eq("session_date", sessionDate)
      .select("id");
    if (error) return { error: dbMessage(error) };
    if (!data?.length) return { error: "يمكن تحيد غير اللي كتبتي اليوم." };
  }
  revalidatePath("/absences");
  return { ok: absent ? "الغياب تسجل" : "رجع حاضر" };
}

export async function updateStudentPhone(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin", "secretary", "absences"]);
  const studentId = String(formData.get("student_id") ?? "");
  if (!UUID_RE.test(studentId)) return { error: "ما لقيناش التلميذ." };
  const field = formData.get("field") === "student" ? "student" : "parent";
  const raw = String(formData.get("phone") ?? "").trim();
  const compact = raw.replace(/[\s.\-()]/g, "");
  if (compact && !/^(0|\+212)[5-7]\d{8}$/.test(compact)) {
    return { error: "النمرة غالطة: خاصها 10 أرقام وتبدا ب 05 ولا 06 ولا 07." };
  }
  const { error } = await supabase.rpc("set_student_phone", {
    p_student_id: studentId,
    p_field: field,
    p_phone: compact,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/absences");
  return { ok: compact ? "النمرة تسجلات" : "النمرة تحيدات" };
}

// Élève : suppression (sans paiement) et archivage avec date de retrait
// ---------------------------------------------------------------------------

function fullDate(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

async function actionMessages() {
  const { getLocale } = await import("@/lib/i18n/server");
  const { getMessages } = await import("@/lib/i18n/core");
  return getMessages(await getLocale());
}


export async function deleteStudentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const m = (await actionMessages()).studentFile;
  const id = String(formData.get("student_id") ?? "");
  const { data, error } = await supabase.rpc("delete_student", { p_student_id: id });
  if (error) return { error: dbMessage(error) };
  const photoPath = (data as { photo_path?: string | null } | null)?.photo_path;
  if (photoPath) {
    await supabase.storage.from("student-photos").remove([photoPath]).catch(() => undefined);
  }
  revalidatePath("/eleves", "layout");
  revalidatePath("/paiements");
  revalidatePath("/");
  notifyDashboard();
  // Depuis une liste, on reste sur place ; depuis la fiche, on revient à la liste des groupes.
  if (formData.get("stay")) return { ok: m.deleted };
  redirect("/eleves?supprime=1");
}

export async function archiveStudentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const m = (await actionMessages()).studentFile;
  const id = String(formData.get("student_id") ?? "");
  const on = fullDate(formData.get("archived_on")) ?? todayInCasablanca();
  const { error } = await supabase.rpc("archive_student", { p_student_id: id, p_on: on });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/eleves", "layout");
  revalidatePath("/paiements");
  revalidatePath("/retards");
  revalidatePath("/partis");
  revalidatePath("/profs");
  revalidatePath("/prof");
  revalidatePath("/");
  notifyDashboard();
  return { ok: m.archivedOk };
}

/** Retire un mois facturé par erreur au début d'une inscription (aucun paiement dessus). */
export async function removeUnpaidStartMonthAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const studentId = String(formData.get("student_id") ?? "");
  const month = String(formData.get("month") ?? "");
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { error: "الشهر غالط." };
  const { error } = await supabase.rpc("remove_unpaid_start_month", { p_student_id: studentId, p_month: month });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/eleves", "layout");
  revalidatePath("/paiements");
  revalidatePath("/retards");
  revalidatePath("/partis");
  revalidatePath("/profs");
  revalidatePath("/professeurs");
  revalidatePath("/");
  notifyDashboard();
  return { ok: "الشهر تحيد. التسجيل كيبدا من الشهر اللي من بعد." };
}

/** Supprime un mois à un élève (ex. mois dupliqué alors qu'il n'était pas là). Mois sans paiement uniquement. */
export async function removeStudentMonthAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const studentId = String(formData.get("student_id") ?? "");
  const month = String(formData.get("month") ?? "");
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { error: "الشهر غالط." };
  const withPayments = formData.get("with_payments") === "1";
  const { error } = await supabase.rpc("remove_student_month", {
    p_student_id: studentId,
    p_month: month,
    p_with_payments: withPayments,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/eleves", "layout");
  revalidatePath("/paiements");
  revalidatePath("/retards");
  revalidatePath("/partis");
  revalidatePath("/profs");
  revalidatePath("/professeurs");
  revalidatePath("/bilans");
  revalidatePath("/");
  notifyDashboard();
  return { ok: "الشهر تمسح." };
}

/** Ajoute un mois à un élève pour les inscriptions choisies (élève venu ce mois-là puis parti, mois oublié…). */
export async function addStudentMonthAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const studentId = String(formData.get("student_id") ?? "");
  const month = String(formData.get("month") ?? "");
  const enrollmentIds = formData.getAll("enrollment_id").map(String).filter(Boolean);
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { error: "الشهر غالط." };
  if (enrollmentIds.length === 0) return { error: "ختار مادة وحدة على الأقل." };
  const { error } = await supabase.rpc("add_student_month", {
    p_student_id: studentId,
    p_month: month,
    p_enrollment_ids: enrollmentIds,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/eleves", "layout");
  revalidatePath("/paiements");
  revalidatePath("/retards");
  revalidatePath("/partis");
  revalidatePath("/profs");
  revalidatePath("/professeurs");
  revalidatePath("/bilans");
  revalidatePath("/");
  notifyDashboard();
  return { ok: "الشهر تزاد." };
}
