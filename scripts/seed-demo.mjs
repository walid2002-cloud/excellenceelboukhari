/**
 * Jeu d'essai FICTIF. Ne pas lancer sur une base qui contient déjà de vrais élèves.
 * Usage : DEMO_SEED_CONFIRM=yes npm run seed:demo
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

for (const file of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // fichier absent
  }
}

if (process.env.DEMO_SEED_CONFIRM !== "yes") {
  console.error("Refusé. Ce script écrit des élèves fictifs. Relancez avec DEMO_SEED_CONFIRM=yes.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Clés Supabase absentes.");
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { count } = await db.from("students").select("id", { count: "exact", head: true });
if ((count ?? 0) > 0) {
  console.error("Des élèves existent déjà. Le jeu d'essai n'a pas été écrit.");
  process.exit(1);
}

const level2 = "10000000-0000-4000-8000-000000000004";
const level3 = "10000000-0000-4000-8000-000000000001";
const math = "20000000-0000-4000-8000-000000000001";
const pc = "20000000-0000-4000-8000-000000000002";
const svt = "20000000-0000-4000-8000-000000000004";
const pack2 = "30000000-0000-4000-8000-000000000027";
const pack3 = "30000000-0000-4000-8000-000000000005";
const amina = "50000000-0000-4000-8000-000000000001";
const youssef = "50000000-0000-4000-8000-000000000002";
const sara = "50000000-0000-4000-8000-000000000003";
const ines = "40000000-0000-4000-8000-000000000001";
const adam = "40000000-0000-4000-8000-000000000002";

const today = new Date();
const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
const previousDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
const previous = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, "0")}-01`;

const { error: teacherError } = await db.from("teachers").insert([
  { id: amina, full_name: "Amina Bennani", phone: "0600000001" },
  { id: youssef, full_name: "Youssef El Amrani", phone: "0600000002" },
  { id: sara, full_name: "Sara Kadiri", phone: "0600000003" },
]);
if (teacherError) throw teacherError;

const { error: groupError } = await db.from("groups").insert([
  { id: "60000000-0000-4000-8000-000000000001", name: "2BAC Maths A", level_id: level2, subject_id: math, teacher_id: amina, weekday: 1, start_time: "18:00", end_time: "20:00" },
  { id: "60000000-0000-4000-8000-000000000002", name: "2BAC PC A", level_id: level2, subject_id: pc, teacher_id: youssef, weekday: 2, start_time: "18:00", end_time: "20:00" },
  { id: "60000000-0000-4000-8000-000000000003", name: "2BAC SVT A", level_id: level2, subject_id: svt, teacher_id: sara, weekday: 3, start_time: "18:00", end_time: "20:00" },
  { id: "60000000-0000-4000-8000-000000000004", name: "3AC Pack A", level_id: level3, subject_id: math, teacher_id: amina, weekday: 4, start_time: "16:30", end_time: "18:30" },
]);
if (groupError) throw groupError;

const { error: studentError } = await db.from("students").insert([
  { id: ines, first_name: "Inès", last_name: "Démo", level_id: level2, parent_name: "Parent Démo", parent_phone: "0600000011", enrolled_on: month, notes: "Fiche fictive — jeu d'essai" },
  { id: adam, first_name: "Adam", last_name: "Démo", level_id: level3, parent_name: "Parent Démo", parent_phone: "0600000012", enrolled_on: previous, notes: "Fiche fictive — jeu d'essai" },
]);
if (studentError) throw studentError;

const { error: enrollmentError } = await db.from("enrollments").insert([
  { id: "70000000-0000-4000-8000-000000000001", student_id: ines, plan_id: pack2, monthly_amount_dh: 700, start_month: month },
  { id: "70000000-0000-4000-8000-000000000002", student_id: adam, plan_id: pack3, monthly_amount_dh: 500, start_month: previous },
]);
if (enrollmentError) throw enrollmentError;

const { error: installmentError } = await db.from("installments").insert([
  { id: "80000000-0000-4000-8000-000000000001", enrollment_id: "70000000-0000-4000-8000-000000000001", student_id: ines, period_month: month, due_date: month.slice(0, 8) + "05", amount_due_dh: 700 },
  { id: "80000000-0000-4000-8000-000000000002", enrollment_id: "70000000-0000-4000-8000-000000000002", student_id: adam, period_month: previous, due_date: previous.slice(0, 8) + "05", amount_due_dh: 500 },
]);
if (installmentError) throw installmentError;

const { error: paymentError } = await db.from("payments").insert([
  { student_id: ines, installment_id: "80000000-0000-4000-8000-000000000001", amount_dh: 700, method: "cash", paid_on: month, receipt_number: "REC-DEMO-00001", idempotency_key: "90000000-0000-4000-8000-000000000001", notes: "Paiement fictif du pack 2BAC" },
  { student_id: adam, installment_id: "80000000-0000-4000-8000-000000000002", amount_dh: 200, method: "cash", paid_on: previous, receipt_number: "REC-DEMO-00002", idempotency_key: "90000000-0000-4000-8000-000000000002", notes: "Acompte fictif, échéance passée" },
]);
if (paymentError) throw paymentError;

const { error: memberError } = await db.from("group_members").insert([
  { student_id: ines, group_id: "60000000-0000-4000-8000-000000000001", joined_on: month },
  { student_id: ines, group_id: "60000000-0000-4000-8000-000000000002", joined_on: month },
  { student_id: ines, group_id: "60000000-0000-4000-8000-000000000003", joined_on: month },
]);
if (memberError) throw memberError;

const password = process.env.DEMO_PASSWORD;
if (password && password.length >= 8) {
  for (const member of [
    { email: "secretaire.demo@example.test", name: "Secrétaire Démo", role: "secretary" },
    { email: "associe.demo@example.test", name: "Associé Démo", role: "associate" },
  ]) {
    const created = await db.auth.admin.createUser({ email: member.email, password, email_confirm: true });
    if (created.error || !created.data.user) {
      console.warn(member.email, created.error?.message);
      continue;
    }
    const profile = await db.from("profiles").insert({
      id: created.data.user.id,
      full_name: member.name,
      role: member.role,
      active: true,
    });
    if (profile.error) console.warn(profile.error.message);
  }
}

console.log("Jeu d'essai fictif écrit : Inès Démo (pack 2BAC 700 DH, soldé) et Adam Démo (pack 3AC 500 DH, acompte 200 DH en retard).");
console.log("Les reçus portent le préfixe REC-DEMO pour rester distincts des reçus réels.");
