"use server";

import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRoles, requireUser } from "@/lib/auth";
import { todayInCasablanca } from "@/lib/dates";
import { dbMessage } from "@/lib/format";
import type { ActionState } from "@/lib/result";
import { one } from "@/lib/result";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { serviceKey } from "@/lib/supabase/env";

function sameSecret(input: string, expected: string) {
  const left = Buffer.from(input);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

const credentials = z.object({
  email: z.string().trim().email("Indiquez un e-mail valide."),
  password: z.string().min(8, "Le mot de passe contient au moins 8 caractères."),
});

export async function login(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = credentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Identifiants incorrects." };
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const { data: profile } = await supabase
    .from("profiles")
    .select("active")
    .eq("id", userId ?? "")
    .maybeSingle();
  if (!profile?.active) {
    await supabase.auth.signOut();
    return { error: "Ce compte n'est pas autorisé. L'administrateur invite les membres de l'équipe." };
  }
  redirect("/");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function setupAdmin(_state: ActionState, formData: FormData): Promise<ActionState> {
  if (process.env.ALLOW_BOOTSTRAP === "false") {
    return { error: "La création du premier administrateur est désactivée." };
  }
  const expected = process.env.BOOTSTRAP_SECRET ?? "";
  if (expected.length < 12) return { error: "BOOTSTRAP_SECRET doit contenir au moins 12 caractères." };
  const secret = String(formData.get("secret") ?? "");
  if (!sameSecret(secret, expected)) return { error: "Secret de démarrage incorrect." };
  const parsed = credentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const name = String(formData.get("full_name") ?? "").trim();
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (name.length < 3) return { error: "Indiquez le nom de l'administrateur." };
  if (!serviceKey()) return { error: "La clé secrète Supabase manque côté serveur." };

  const admin = createAdminClient();
  const { count } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .eq("active", true);
  if ((count ?? 0) > 0) return { error: "Un administrateur existe déjà." };

  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
  });
  if (error || !data.user) return { error: error?.message ?? "Le compte n'a pas été créé." };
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
  if (file.size > 5 * 1024 * 1024) return "La photo dépasse 5 Mo.";
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : file.type === "image/jpeg" ? "jpg" : null;
  if (!ext) return "Utilisez une photo JPEG, PNG ou WebP.";
  const path = `${studentId}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error } = await supabase.storage.from("student-photos").upload(path, bytes, {
    contentType: file.type,
    upsert: false,
  });
  if (error) return "La photo n'a pas pu être enregistrée.";
  const { error: pathError } = await supabase.rpc("set_photo_path", {
    p_student_id: studentId,
    p_path: path,
  });
  if (pathError) return dbMessage(pathError);
  if (previousPath) await supabase.storage.from("student-photos").remove([previousPath]);
  return null;
}

export async function createStudent(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const planIds = formData.getAll("plan_id").map(String).filter(Boolean);
  const groupIds = formData.getAll("group_id").map(String).filter(Boolean);
  const { data, error } = await supabase.rpc("create_student", {
    p_first_name: String(formData.get("first_name") ?? ""),
    p_last_name: String(formData.get("last_name") ?? ""),
    p_level_id: String(formData.get("level_id") ?? ""),
    p_parent_name: String(formData.get("parent_name") ?? ""),
    p_parent_phone: String(formData.get("parent_phone") ?? ""),
    p_enrolled_on: String(formData.get("enrolled_on") ?? todayInCasablanca()),
    p_notes: String(formData.get("notes") ?? ""),
    p_plan_ids: planIds,
  });
  if (error) return { error: dbMessage(error) };
  const studentId = String(one(data) ?? data ?? "");
  if (!studentId) return { error: "L'inscription n'a pas abouti." };
  for (const groupId of groupIds) {
    const assigned = await supabase.rpc("assign_group", {
      p_student_id: studentId,
      p_group_id: groupId,
    });
    if (assigned.error) return { error: dbMessage(assigned.error), id: studentId };
  }
  const photoError = await savePhoto(studentId, formData, null);
  revalidatePath("/eleves");
  revalidatePath("/");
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
  if (photoError) return { error: photoError };
  return { ok: "Fiche enregistrée." };
}

export async function changeFormula(studentId: string, formData: FormData) {
  const { supabase, profile } = await requireUser();
  const mode = String(formData.get("mode") ?? "next_month");
  if (mode === "correct_unpaid_current" && profile.role !== "admin") {
    return { error: "Accès refusé." };
  }
  if (profile.role === "associate") return { error: "Accès refusé." };
  const { error } = await supabase.rpc("set_formula", {
    p_student_id: studentId,
    p_plan_ids: formData.getAll("plan_id").map(String).filter(Boolean),
    p_mode: mode,
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath(`/eleves/${studentId}`);
  return { ok: mode === "next_month" ? "La nouvelle formule s'applique le mois prochain." : "La formule de ce mois a été corrigée." };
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
  return { ok: "Élève affecté au groupe." };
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
  return { ok: "Élève retiré du groupe." };
}

export async function recordPayment(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const amount = Number(formData.get("amount"));
  const { data, error } = await supabase.rpc("record_payment", {
    p_installment_id: String(formData.get("installment_id") ?? ""),
    p_amount: amount,
    p_method: String(formData.get("method") ?? "cash"),
    p_paid_on: String(formData.get("paid_on") ?? todayInCasablanca()),
    p_notes: String(formData.get("notes") ?? ""),
    p_idempotency_key: String(formData.get("idempotency_key") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  const row = one(data) as { id?: string } | null;
  revalidatePath("/paiements");
  revalidatePath("/");
  revalidatePath("/retards");
  redirect(`/paiements?recu=${row?.id ?? ""}`);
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
  return { ok: "Encaissement annulé et journalisé." };
}

export async function saveTeacher(_state: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireRoles(["admin"]);
  const name = String(formData.get("full_name") ?? "").trim();
  if (name.length < 3) return { error: "Indiquez le nom du professeur." };
  const id = String(formData.get("id") ?? "");
  const payload = {
    full_name: name,
    phone: String(formData.get("phone") ?? "").trim() || null,
    active: formData.get("active") !== "off",
  };
  const { error } = id
    ? await supabase.from("teachers").update(payload).eq("id", id)
    : await supabase.from("teachers").insert(payload);
  if (error) return { error: dbMessage(error) };
  revalidatePath("/professeurs");
  return { ok: "Professeur enregistré." };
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
    end_time: String(formData.get("end_time") ?? "20:00"),
    active: formData.get("active") !== "off",
  };
  if (payload.name.length < 2) return { error: "Nommez le groupe." };
  const id = String(formData.get("id") ?? "");
  const { error } = id
    ? await supabase.from("groups").update(payload).eq("id", id)
    : await supabase.from("groups").insert(payload);
  if (error) return { error: dbMessage(error) };
  revalidatePath("/groupes");
  return { ok: "Groupe enregistré." };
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
  return { ok: "Versement enregistré." };
}

export async function voidPayout(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("void_payout", {
    p_payout_id: String(formData.get("payout_id") ?? ""),
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/professeurs");
  return { ok: "Versement annulé." };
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
  return { ok: "Tarif enregistré. Les échéances déjà créées restent inchangées." };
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
  return { ok: "Formule ajoutée." };
}

export async function createSubject(formData: FormData) {
  const { supabase } = await requireRoles(["admin"]);
  const { error } = await supabase.rpc("create_subject", {
    p_code: String(formData.get("code") ?? ""),
    p_name: String(formData.get("name") ?? ""),
  });
  if (error) return { error: dbMessage(error) };
  revalidatePath("/parametres");
  return { ok: "Matière ajoutée." };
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
  return { ok: "Part professeur enregistrée." };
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
  return { ok: "Réglages enregistrés. Les échéances déjà ouvertes gardent leur date." };
}

const inviteSchema = z.object({
  email: z.string().trim().email("Indiquez un e-mail valide."),
  password: z.string().min(8, "Le mot de passe contient au moins 8 caractères."),
  full_name: z.string().trim().min(3, "Indiquez le nom."),
  role: z.enum(["admin", "secretary", "associate"]),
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
  if (error || !data.user) return { error: error?.message ?? "Invitation impossible." };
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
  return { ok: `Compte créé pour ${parsed.data.full_name}. Transmettez le mot de passe par un canal sûr, puis demandez de le changer.` };
}

export async function setMemberActive(formData: FormData) {
  const { supabase, profile } = await requireRoles(["admin"]);
  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";
  if (id === profile.id && !active) return { error: "Vous ne pouvez pas désactiver votre propre compte ici." };
  const { error } = await supabase.from("profiles").update({ active }).eq("id", id);
  if (error) return { error: dbMessage(error) };
  const admin = createAdminClient();
  await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  revalidatePath("/equipe");
  return { ok: active ? "Compte réactivé." : "Compte désactivé." };
}

export async function changeFormulaAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return (await changeFormula(String(formData.get("student_id") ?? ""), formData)) ?? {};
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
  if (password.length < 8) return { error: "Le mot de passe contient au moins 8 caractères." };
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(String(formData.get("id") ?? ""), { password });
  if (error) return { error: error.message };
  return { ok: "Mot de passe réinitialisé." };
}
