/**
 * Remplit le centre avec beaucoup d'élèves + photos.
 * Ne touche PAS aux professeurs (ceux du centre restent).
 * Usage : node scripts/seed-many-students.mjs
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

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

const L = {
  "3AC": "10000000-0000-4000-8000-000000000001",
  TCS: "10000000-0000-4000-8000-000000000002",
  "1BAC": "10000000-0000-4000-8000-000000000003",
  "2BAC": "10000000-0000-4000-8000-000000000004",
};

const G = {
  "2bac-math": "41000000-0000-4000-8000-000000000001",
  "2bac-pc": "41000000-0000-4000-8000-000000000002",
  "2bac-svt": "41000000-0000-4000-8000-000000000003",
  "3ac-math": "41000000-0000-4000-8000-000000000011",
  "3ac-pc": "41000000-0000-4000-8000-000000000012",
  "3ac-fr": "41000000-0000-4000-8000-000000000013",
  "3ac-svt": "41000000-0000-4000-8000-000000000014",
  "1bac-fr": "41000000-0000-4000-8000-000000000021",
  "1bac-math": "41000000-0000-4000-8000-000000000022",
  "1bac-pc": "41000000-0000-4000-8000-000000000023",
  "1bac-hg": "41000000-0000-4000-8000-000000000024",
  "1bac-ei": "41000000-0000-4000-8000-000000000025",
  "tcs-math": "41000000-0000-4000-8000-000000000031",
  "tcs-pc": "41000000-0000-4000-8000-000000000032",
};

const P = {
  "3ac-math": "30000000-0000-4000-8000-000000000001",
  "3ac-pc": "30000000-0000-4000-8000-000000000002",
  "3ac-fr": "30000000-0000-4000-8000-000000000003",
  "3ac-svt": "30000000-0000-4000-8000-000000000004",
  "3ac-pack4": "30000000-0000-4000-8000-000000000005",
  "1bac-fr": "30000000-0000-4000-8000-000000000011",
  "1bac-math": "30000000-0000-4000-8000-000000000012",
  "1bac-pc": "30000000-0000-4000-8000-000000000013",
  "1bac-hg": "30000000-0000-4000-8000-000000000014",
  "1bac-ei": "30000000-0000-4000-8000-000000000015",
  "1bac-pack-sci": "30000000-0000-4000-8000-000000000016",
  "1bac-pack-lit": "30000000-0000-4000-8000-000000000017",
  "1bac-pack5": "30000000-0000-4000-8000-000000000018",
  "2bac-math": "30000000-0000-4000-8000-000000000021",
  "2bac-pc": "30000000-0000-4000-8000-000000000022",
  "2bac-svt": "30000000-0000-4000-8000-000000000023",
  "2bac-math-pc": "30000000-0000-4000-8000-000000000024",
  "2bac-pack3": "30000000-0000-4000-8000-000000000027",
  "tcs-math": "30000000-0000-4000-8000-000000000031",
  "tcs-pc": "30000000-0000-4000-8000-000000000032",
  "tcs-pack": "30000000-0000-4000-8000-000000000033",
};

const S = {
  MATH: "20000000-0000-4000-8000-000000000001",
  PC: "20000000-0000-4000-8000-000000000002",
};

const FIRST = [
  "Yasmine", "Omar", "Salma", "Anas", "Imane", "Mehdi", "Nour", "Ziad", "Sara", "Adam",
  "Hiba", "Youssef", "Aya", "Rania", "Hamza", "Lina", "Amine", "Kawtar", "Reda", "Soukaina",
  "Ilyas", "Meryem", "Othmane", "Chaimae", "Bilal", "Fatima", "Ismail", "Nada", "Walid", "Ghita",
  "Karim", "Salma", "Zineb", "Ayoub", "Ines", "Sofiane", "Malak", "Hassan", "Rim", "Taha",
];
const LAST = [
  "Alaoui", "Benjelloun", "Idrissi", "Chraibi", "Fassi", "Amrani", "Berrada", "Mansouri", "Touil",
  "Kettani", "Zahraoui", "Naciri", "Tazi", "Cherkaoui", "Ouazzani", "Bennani", "El Amrani", "Squalli",
  "Kadiri", "Lahlou", "Senoussi", "Bensouda", "Filali", "Hajji", "Mekki", "Rahmani", "Saadi", "Tahiri",
  "Ziani", "Bouziane", "Daoudi", "El Fassi", "Gharbi", "Hamdi", "Jebli", "Khalil", "Lamrani", "Mouline",
];
const PARENT_FIRST = ["Fatima", "Hassan", "Amina", "Khalid", "Rachida", "Said", "Leila", "Omar", "Nadia", "Samir"];

const COLORS = ["#524efd", "#fc3a72", "#2bc4a0", "#fdb944", "#1b1764", "#7c6cff", "#e85d4c", "#3aa0c8"];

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

const sid = (n) => `b1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const eid = (n) => `b2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const iid = (n) => `b3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pid = (n) => `b4000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const templates = [
  // 3AC
  ...Array.from({ length: 12 }, () => ({
    level: L["3AC"],
    plan: P["3ac-pack4"],
    amount: 500,
    groups: [G["3ac-math"], G["3ac-pc"], G["3ac-fr"], G["3ac-svt"]],
  })),
  ...Array.from({ length: 5 }, () => ({
    level: L["3AC"],
    plan: P["3ac-math"],
    amount: 150,
    groups: [G["3ac-math"]],
  })),
  ...Array.from({ length: 4 }, () => ({
    level: L["3AC"],
    plan: P["3ac-fr"],
    amount: 150,
    groups: [G["3ac-fr"]],
  })),
  ...Array.from({ length: 4 }, () => ({
    level: L["3AC"],
    plan: P["3ac-pc"],
    amount: 150,
    groups: [G["3ac-pc"]],
  })),
  // TCS
  ...Array.from({ length: 10 }, () => ({
    level: L.TCS,
    plan: P["tcs-pack"],
    amount: 350,
    groups: [G["tcs-math"], G["tcs-pc"]],
  })),
  ...Array.from({ length: 5 }, () => ({
    level: L.TCS,
    plan: P["tcs-math"],
    amount: 200,
    groups: [G["tcs-math"]],
  })),
  ...Array.from({ length: 5 }, () => ({
    level: L.TCS,
    plan: P["tcs-pc"],
    amount: 200,
    groups: [G["tcs-pc"]],
  })),
  // 1BAC
  ...Array.from({ length: 10 }, () => ({
    level: L["1BAC"],
    plan: P["1bac-pack-sci"],
    amount: 700,
    groups: [G["1bac-fr"], G["1bac-math"], G["1bac-pc"]],
  })),
  ...Array.from({ length: 6 }, () => ({
    level: L["1BAC"],
    plan: P["1bac-pack-lit"],
    amount: 600,
    groups: [G["1bac-fr"], G["1bac-hg"], G["1bac-ei"]],
  })),
  ...Array.from({ length: 4 }, () => ({
    level: L["1BAC"],
    plan: P["1bac-pack5"],
    amount: 1000,
    groups: [G["1bac-fr"], G["1bac-math"], G["1bac-pc"], G["1bac-hg"], G["1bac-ei"]],
  })),
  ...Array.from({ length: 5 }, () => ({
    level: L["1BAC"],
    plan: P["1bac-fr"],
    amount: 300,
    groups: [G["1bac-fr"]],
  })),
  ...Array.from({ length: 5 }, () => ({
    level: L["1BAC"],
    plan: P["1bac-math"],
    amount: 250,
    groups: [G["1bac-math"]],
  })),
  // 2BAC
  ...Array.from({ length: 10 }, () => ({
    level: L["2BAC"],
    plan: P["2bac-pack3"],
    amount: 700,
    groups: [G["2bac-math"], G["2bac-pc"], G["2bac-svt"]],
  })),
  ...Array.from({ length: 6 }, () => ({
    level: L["2BAC"],
    plan: P["2bac-math-pc"],
    amount: 500,
    groups: [G["2bac-math"], G["2bac-pc"]],
  })),
  ...Array.from({ length: 4 }, () => ({
    level: L["2BAC"],
    plan: P["2bac-svt"],
    amount: 250,
    groups: [G["2bac-svt"]],
  })),
  ...Array.from({ length: 5 }, () => ({
    level: L["2BAC"],
    plan: P["2bac-math"],
    amount: 250,
    groups: [G["2bac-math"]],
  })),
];

function payKind(_i) {
  // Tous payés (soldés) pour une démo claire.
  return { pay: "full" };
}

const students = templates.map((tpl, i) => {
  const n = i + 1;
  const first = FIRST[i % FIRST.length];
  const last = LAST[(i * 7 + 3) % LAST.length];
  const parent = PARENT_FIRST[i % PARENT_FIRST.length];
  const pay = payKind(i);
  return {
    id: sid(n),
    first_name: first,
    last_name: last,
    level_id: tpl.level,
    parent_name: `${parent} ${LAST[(i * 5) % LAST.length]}`,
    parent_phone: `06${String(12000000 + n).slice(-8)}`,
    enrolled_on: i % 3 === 0 ? PREV : MONTH,
    plan: tpl.plan,
    amount: tpl.amount,
    groups: tpl.groups,
    ...pay,
    paid: pay.pay === "partial" ? Math.round(tpl.amount * (pay.paidRatio || 0.4)) : undefined,
    color: COLORS[i % COLORS.length],
  };
});

async function must(label, result) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}

async function makePhoto(student) {
  const initials = `${student.first_name[0] ?? "?"}${student.last_name[0] ?? "?"}`.toUpperCase();
  const svg = `
    <svg width="256" height="256" xmlns="http://www.w3.org/2000/svg">
      <rect width="256" height="256" rx="28" fill="${student.color}"/>
      <text x="128" y="148" text-anchor="middle" font-family="Arial, Helvetica, sans-serif"
        font-size="96" font-weight="700" fill="#ffffff">${initials}</text>
    </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

console.log(`Préparation de ${students.length} élèves…`);

// Plans TCS si absents
await must(
  "tcs plans",
  await db.from("plans").upsert(
    [
      { id: P["tcs-math"], level_id: L.TCS, name: "Mathématiques", kind: "subject", price_dh: 200, active: true },
      { id: P["tcs-pc"], level_id: L.TCS, name: "Physique-Chimie", kind: "subject", price_dh: 200, active: true },
      { id: P["tcs-pack"], level_id: L.TCS, name: "Pack Maths + Physique-Chimie", kind: "pack", price_dh: 350, active: true },
    ],
    { onConflict: "id" },
  ),
);

// Lier matières des packs TCS
const { data: existingPs } = await db
  .from("plan_subjects")
  .select("plan_id, subject_id")
  .in("plan_id", [P["tcs-math"], P["tcs-pc"], P["tcs-pack"]]);
const have = new Set((existingPs || []).map((row) => `${row.plan_id}:${row.subject_id}`));
const planSubjects = [
  { plan_id: P["tcs-math"], subject_id: S.MATH },
  { plan_id: P["tcs-pc"], subject_id: S.PC },
  { plan_id: P["tcs-pack"], subject_id: S.MATH },
  { plan_id: P["tcs-pack"], subject_id: S.PC },
].filter((row) => !have.has(`${row.plan_id}:${row.subject_id}`));
if (planSubjects.length) {
  await must("plan_subjects", await db.from("plan_subjects").insert(planSubjects));
}

const seedIds = students.map((s) => s.id);

// Nettoyage ancien bulk
await must("cleanup payments", await db.from("payments").delete().in("student_id", seedIds));
await must("cleanup installments", await db.from("installments").delete().in("student_id", seedIds));
await must("cleanup members", await db.from("group_members").delete().in("student_id", seedIds));
await must("cleanup enrollments", await db.from("enrollments").delete().in("student_id", seedIds));
// remove old photos from storage best-effort
const { data: oldStudents } = await db.from("students").select("id, photo_path").in("id", seedIds);
const oldPaths = (oldStudents || []).map((s) => s.photo_path).filter(Boolean);
if (oldPaths.length) await db.storage.from("student-photos").remove(oldPaths);
await must("cleanup students", await db.from("students").delete().in("id", seedIds));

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
      notes: null,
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
    receipt_number: `REC-BULK-${String(p).padStart(5, "0")}`,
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

console.log("Génération et upload des photos…");
let photosOk = 0;
for (const student of students) {
  const photoId = randomUUID();
  const path = `${student.id}/${photoId}.jpg`;
  const bytes = await makePhoto(student);
  const up = await db.storage.from("student-photos").upload(path, bytes, {
    contentType: "image/jpeg",
    upsert: true,
  });
  if (up.error) {
    console.warn(`photo ${student.first_name}: ${up.error.message}`);
    continue;
  }
  const upd = await db.from("students").update({ photo_path: path }).eq("id", student.id);
  if (upd.error) {
    console.warn(`path ${student.first_name}: ${upd.error.message}`);
    continue;
  }
  photosOk += 1;
}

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

console.log(`OK — ${teacherCount} professeurs (inchangés), ${studentCount} élèves actifs.`);
console.log("Par groupe :", counts);
console.log(`${payments.length} paiements · ${photosOk} photos.`);
