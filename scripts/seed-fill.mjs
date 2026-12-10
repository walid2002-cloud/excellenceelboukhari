/**
 * Remplit le centre avec des professeurs et élèves de démo (3AC, 1er bac, 2ème bac).
 * Conserve Lina El Amrani et les 3 professeurs déjà présents.
 * Usage : node scripts/seed-fill.mjs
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
    // absent
  }
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Clés Supabase absentes.");
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const L3AC = "10000000-0000-4000-8000-000000000001";
const L1BAC = "10000000-0000-4000-8000-000000000003";
const L2BAC = "10000000-0000-4000-8000-000000000004";
const MATH = "20000000-0000-4000-8000-000000000001";
const PC = "20000000-0000-4000-8000-000000000002";
const FR = "20000000-0000-4000-8000-000000000003";
const SVT = "20000000-0000-4000-8000-000000000004";
const HG = "20000000-0000-4000-8000-000000000005";
const EI = "20000000-0000-4000-8000-000000000006";

const AMINA = "40000000-0000-4000-8000-000000000001";
const YOUSSEF = "40000000-0000-4000-8000-000000000002";
const SARA = "40000000-0000-4000-8000-000000000003";
const KARIM = "40000000-0000-4000-8000-000000000004";
const NADIA = "40000000-0000-4000-8000-000000000005";
const HICHAM = "40000000-0000-4000-8000-000000000006";

const G = {
  "3ac-math": "41000000-0000-4000-8000-000000000011",
  "3ac-pc": "41000000-0000-4000-8000-000000000012",
  "3ac-fr": "41000000-0000-4000-8000-000000000013",
  "3ac-svt": "41000000-0000-4000-8000-000000000014",
  "1bac-fr": "41000000-0000-4000-8000-000000000021",
  "1bac-math": "41000000-0000-4000-8000-000000000022",
  "1bac-pc": "41000000-0000-4000-8000-000000000023",
  "1bac-hg": "41000000-0000-4000-8000-000000000024",
  "1bac-ei": "41000000-0000-4000-8000-000000000025",
  "2bac-math": "41000000-0000-4000-8000-000000000001",
  "2bac-pc": "41000000-0000-4000-8000-000000000002",
  "2bac-svt": "41000000-0000-4000-8000-000000000003",
};

const P = {
  "3ac-pack4": "30000000-0000-4000-8000-000000000005",
  "3ac-math": "30000000-0000-4000-8000-000000000001",
  "3ac-fr": "30000000-0000-4000-8000-000000000003",
  "1bac-pack-sci": "30000000-0000-4000-8000-000000000016",
  "1bac-pack-lit": "30000000-0000-4000-8000-000000000017",
  "1bac-fr": "30000000-0000-4000-8000-000000000011",
  "2bac-pack3": "30000000-0000-4000-8000-000000000027",
  "2bac-math-pc": "30000000-0000-4000-8000-000000000024",
  "2bac-svt": "30000000-0000-4000-8000-000000000023",
};

function monthStart(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
function prevMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return monthStart(d);
}
const MONTH = monthStart();
const PREV = prevMonth();
const DUE = `${MONTH.slice(0, 8)}05`;

const sid = (n) => `a1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const eid = (n) => `a2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const iid = (n) => `a3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pid = (n) => `a4000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const teachers = [
  { id: KARIM, full_name: "Karim Tazi", phone: "0611223301", active: true },
  { id: NADIA, full_name: "Nadia Cherkaoui", phone: "0611223302", active: true },
  { id: HICHAM, full_name: "Hicham Ouazzani", phone: "0611223303", active: true },
];

const groups = [
  { id: G["3ac-math"], name: "3AC Maths", level_id: L3AC, subject_id: MATH, teacher_id: AMINA, weekday: 1, start_time: "16:00", end_time: "18:00", active: true },
  { id: G["3ac-pc"], name: "3AC PC", level_id: L3AC, subject_id: PC, teacher_id: YOUSSEF, weekday: 2, start_time: "16:00", end_time: "18:00", active: true },
  { id: G["3ac-fr"], name: "3AC Français", level_id: L3AC, subject_id: FR, teacher_id: NADIA, weekday: 3, start_time: "16:00", end_time: "18:00", active: true },
  { id: G["3ac-svt"], name: "3AC SVT", level_id: L3AC, subject_id: SVT, teacher_id: SARA, weekday: 4, start_time: "16:00", end_time: "18:00", active: true },
  { id: G["1bac-fr"], name: "1BAC Français", level_id: L1BAC, subject_id: FR, teacher_id: NADIA, weekday: 1, start_time: "18:00", end_time: "20:00", active: true },
  { id: G["1bac-math"], name: "1BAC Maths", level_id: L1BAC, subject_id: MATH, teacher_id: AMINA, weekday: 2, start_time: "18:00", end_time: "20:00", active: true },
  { id: G["1bac-pc"], name: "1BAC PC", level_id: L1BAC, subject_id: PC, teacher_id: YOUSSEF, weekday: 3, start_time: "18:00", end_time: "20:00", active: true },
  { id: G["1bac-hg"], name: "1BAC HG", level_id: L1BAC, subject_id: HG, teacher_id: KARIM, weekday: 4, start_time: "18:00", end_time: "20:00", active: true },
  { id: G["1bac-ei"], name: "1BAC EI", level_id: L1BAC, subject_id: EI, teacher_id: HICHAM, weekday: 5, start_time: "18:00", end_time: "20:00", active: true },
];

const students = [
  { id: sid(1), first_name: "Yasmine", last_name: "Alaoui", level_id: L3AC, parent_name: "Fatima Alaoui", parent_phone: "0612001001", enrolled_on: PREV, plan: P["3ac-pack4"], amount: 500, groups: [G["3ac-math"], G["3ac-pc"], G["3ac-fr"], G["3ac-svt"]], pay: "full" },
  { id: sid(2), first_name: "Omar", last_name: "Benjelloun", level_id: L3AC, parent_name: "Hassan Benjelloun", parent_phone: "0612001002", enrolled_on: MONTH, plan: P["3ac-pack4"], amount: 500, groups: [G["3ac-math"], G["3ac-pc"], G["3ac-fr"], G["3ac-svt"]], pay: "partial", paid: 200 },
  { id: sid(3), first_name: "Salma", last_name: "Idrissi", level_id: L3AC, parent_name: "Amina Idrissi", parent_phone: "0612001003", enrolled_on: MONTH, plan: P["3ac-math"], amount: 150, groups: [G["3ac-math"]], pay: "none" },
  { id: sid(4), first_name: "Anas", last_name: "Chraibi", level_id: L3AC, parent_name: "Khalid Chraibi", parent_phone: "0612001004", enrolled_on: MONTH, plan: P["3ac-fr"], amount: 150, groups: [G["3ac-fr"]], pay: "full" },
  { id: sid(5), first_name: "Imane", last_name: "Fassi", level_id: L1BAC, parent_name: "Rachida Fassi", parent_phone: "0612002001", enrolled_on: PREV, plan: P["1bac-pack-sci"], amount: 700, groups: [G["1bac-fr"], G["1bac-math"], G["1bac-pc"]], pay: "full" },
  { id: sid(6), first_name: "Mehdi", last_name: "Amrani", level_id: L1BAC, parent_name: "Said Amrani", parent_phone: "0612002002", enrolled_on: MONTH, plan: P["1bac-pack-lit"], amount: 600, groups: [G["1bac-fr"], G["1bac-hg"], G["1bac-ei"]], pay: "partial", paid: 300 },
  { id: sid(7), first_name: "Nour", last_name: "Berrada", level_id: L1BAC, parent_name: "Leila Berrada", parent_phone: "0612002003", enrolled_on: MONTH, plan: P["1bac-fr"], amount: 300, groups: [G["1bac-fr"]], pay: "none" },
  { id: sid(8), first_name: "Ziad", last_name: "Mansouri", level_id: L1BAC, parent_name: "Omar Mansouri", parent_phone: "0612002004", enrolled_on: MONTH, plan: P["1bac-pack-sci"], amount: 700, groups: [G["1bac-fr"], G["1bac-math"], G["1bac-pc"]], pay: "full" },
  { id: sid(9), first_name: "Sara", last_name: "Touil", level_id: L2BAC, parent_name: "Nadia Touil", parent_phone: "0612003001", enrolled_on: MONTH, plan: P["2bac-pack3"], amount: 700, groups: [G["2bac-math"], G["2bac-pc"], G["2bac-svt"]], pay: "partial", paid: 350 },
  { id: sid(10), first_name: "Adam", last_name: "Kettani", level_id: L2BAC, parent_name: "Samir Kettani", parent_phone: "0612003002", enrolled_on: MONTH, plan: P["2bac-math-pc"], amount: 500, groups: [G["2bac-math"], G["2bac-pc"]], pay: "full" },
  { id: sid(11), first_name: "Hiba", last_name: "Zahraoui", level_id: L2BAC, parent_name: "Meryem Zahraoui", parent_phone: "0612003003", enrolled_on: PREV, plan: P["2bac-svt"], amount: 250, groups: [G["2bac-svt"]], pay: "full" },
  { id: sid(12), first_name: "Youssef", last_name: "Naciri", level_id: L2BAC, parent_name: "Abdellah Naciri", parent_phone: "0612003004", enrolled_on: MONTH, plan: P["2bac-pack3"], amount: 700, groups: [G["2bac-math"], G["2bac-pc"], G["2bac-svt"]], pay: "none" },
];

async function must(label, result) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}

const seedIds = students.map((s) => s.id);
await must("cleanup payments", await db.from("payments").delete().in("student_id", seedIds));
await must("cleanup installments", await db.from("installments").delete().in("student_id", seedIds));
await must("cleanup members", await db.from("group_members").delete().in("student_id", seedIds));
await must("cleanup enrollments", await db.from("enrollments").delete().in("student_id", seedIds));
await must("cleanup students", await db.from("students").delete().in("id", seedIds));

await must("teachers", await db.from("teachers").upsert(teachers, { onConflict: "id" }));
await must("groups", await db.from("groups").upsert(groups, { onConflict: "id" }));
await must(
  "students",
  await db.from("students").insert(
    students.map((s) => ({
      id: s.id,
      first_name: s.first_name,
      last_name: s.last_name,
      level_id: s.level_id,
      parent_name: s.parent_name,
      parent_phone: s.parent_phone,
      enrolled_on: s.enrolled_on,
      status: "active",
      notes: "Données de démonstration",
    })),
  ),
);
await must(
  "enrollments",
  await db.from("enrollments").insert(
    students.map((s, i) => ({
      id: eid(i + 1),
      student_id: s.id,
      plan_id: s.plan,
      monthly_amount_dh: s.amount,
      start_month: `${s.enrolled_on.slice(0, 8)}01`,
    })),
  ),
);
await must(
  "installments",
  await db.from("installments").insert(
    students.map((s, i) => ({
      id: iid(i + 1),
      enrollment_id: eid(i + 1),
      student_id: s.id,
      period_month: MONTH,
      due_date: DUE,
      amount_due_dh: s.amount,
    })),
  ),
);

const payments = [];
let p = 1;
for (let i = 0; i < students.length; i += 1) {
  const s = students[i];
  if (s.pay === "none") continue;
  const amount = s.pay === "full" ? s.amount : s.paid || 0;
  if (!amount) continue;
  payments.push({
    id: pid(p),
    student_id: s.id,
    installment_id: iid(i + 1),
    amount_dh: amount,
    method: "cash",
    paid_on: MONTH,
    receipt_number: `REC-DEMO-${String(p).padStart(5, "0")}`,
    idempotency_key: pid(p),
    notes: "Paiement démo",
  });
  p += 1;
}
if (payments.length) await must("payments", await db.from("payments").insert(payments));

const members = students.flatMap((s) =>
  s.groups.map((groupId) => ({ student_id: s.id, group_id: groupId, joined_on: s.enrolled_on })),
);
await must("group_members", await db.from("group_members").insert(members));

const [{ count: teacherCount }, { count: studentCount }] = await Promise.all([
  db.from("teachers").select("id", { count: "exact", head: true }).eq("active", true),
  db.from("students").select("id", { count: "exact", head: true }).eq("status", "active"),
]);
const byLevel = await db.from("students").select("level_id, levels(code)").eq("status", "active");
const counts = {};
for (const row of byLevel.data || []) {
  const code = row.levels?.code || "?";
  counts[code] = (counts[code] || 0) + 1;
}

console.log(`OK — ${teacherCount} professeurs, ${studentCount} élèves.`);
console.log("Par groupe :", counts);
console.log(`${payments.length} paiements démo (préfixe REC-DEMO). Lina El Amrani conservée.`);
