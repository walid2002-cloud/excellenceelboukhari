/**
 * Professeurs réels + parts par élève (3AC, TCS, 1BAC, 2BAC).
 * Usage : node scripts/seed-teachers-shares.mjs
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

const L = {
  "3AC": "10000000-0000-4000-8000-000000000001",
  TCS: "10000000-0000-4000-8000-000000000002",
  "1BAC": "10000000-0000-4000-8000-000000000003",
  "2BAC": "10000000-0000-4000-8000-000000000004",
};
const S = {
  MATH: "20000000-0000-4000-8000-000000000001",
  PC: "20000000-0000-4000-8000-000000000002",
  FR: "20000000-0000-4000-8000-000000000003",
  SVT: "20000000-0000-4000-8000-000000000004",
  HG: "20000000-0000-4000-8000-000000000005",
  EI: "20000000-0000-4000-8000-000000000006",
};

// Ne pas confondre le professeur de français 3AC avec le professeur de maths.
const { data: french3ac, error: lookupError } = await db.from("teachers")
  .select("id").ilike("full_name", "AMINE BALZIOUI").maybeSingle();
if (lookupError) throw lookupError;
const T = {
  balzioui: french3ac?.id ?? crypto.randomUUID(),
  amine: "40000000-0000-4000-8000-000000000010",
  ayoub: "40000000-0000-4000-8000-000000000011",
  elboukhari: "40000000-0000-4000-8000-000000000012",
  mohcine: "40000000-0000-4000-8000-000000000013",
  lamine: "40000000-0000-4000-8000-000000000014",
  raziki: "40000000-0000-4000-8000-000000000015",
  nebrassi: "40000000-0000-4000-8000-000000000016",
  souhaib: "40000000-0000-4000-8000-000000000017",
  anouar: "40000000-0000-4000-8000-000000000018",
  hicham: "40000000-0000-4000-8000-000000000019",
  meryam: "40000000-0000-4000-8000-000000000020",
};

const teachers = [
  ...(!french3ac ? [{ id: T.balzioui, full_name: "AMINE BALZIOUI", phone: null, active: true }] : []),
  { id: T.amine, full_name: "Amine", phone: null, active: true },
  { id: T.ayoub, full_name: "Ayoub", phone: null, active: true },
  { id: T.elboukhari, full_name: "Elboukhari", phone: null, active: true },
  { id: T.mohcine, full_name: "Mohcine", phone: null, active: true },
  { id: T.lamine, full_name: "Lamine", phone: null, active: true },
  { id: T.raziki, full_name: "Raziki", phone: null, active: true },
  { id: T.nebrassi, full_name: "Nebrassi", phone: null, active: true },
  { id: T.souhaib, full_name: "Souhaib", phone: null, active: true },
  { id: T.anouar, full_name: "Anouar", phone: null, active: true },
  { id: T.hicham, full_name: "Hicham", phone: null, active: true },
  { id: T.meryam, full_name: "Meryam", phone: null, active: true },
];

/** Parts professeur (DH / élève). */
const shares = [
  // 2BAC
  { level: L["2BAC"], subject: S.MATH, amount: 150 },
  { level: L["2BAC"], subject: S.PC, amount: 150 },
  { level: L["2BAC"], subject: S.SVT, amount: 150 },
  // 1BAC
  { level: L["1BAC"], subject: S.FR, amount: 200 },
  { level: L["1BAC"], subject: S.MATH, amount: 150 },
  { level: L["1BAC"], subject: S.PC, amount: 100 },
  { level: L["1BAC"], subject: S.HG, amount: 85 },
  { level: L["1BAC"], subject: S.EI, amount: 100 },
  // TCS
  { level: L.TCS, subject: S.MATH, amount: 100 },
  { level: L.TCS, subject: S.PC, amount: 100 },
  // 3AC
  { level: L["3AC"], subject: S.MATH, amount: 100 },
  { level: L["3AC"], subject: S.PC, amount: 75 },
  { level: L["3AC"], subject: S.FR, amount: 85 },
  { level: L["3AC"], subject: S.SVT, amount: 75 },
];

const groups = [
  // 2BAC
  { id: "41000000-0000-4000-8000-000000000001", name: "2BAC Maths", level_id: L["2BAC"], subject_id: S.MATH, teacher_id: T.amine, weekday: 1, start_time: "18:00", end_time: "20:00", active: true },
  { id: "41000000-0000-4000-8000-000000000002", name: "2BAC PC", level_id: L["2BAC"], subject_id: S.PC, teacher_id: T.ayoub, weekday: 2, start_time: "18:00", end_time: "20:00", active: true },
  { id: "41000000-0000-4000-8000-000000000003", name: "2BAC SVT", level_id: L["2BAC"], subject_id: S.SVT, teacher_id: T.elboukhari, weekday: 3, start_time: "18:00", end_time: "20:00", active: true },
  // 1BAC
  { id: "41000000-0000-4000-8000-000000000021", name: "1BAC Français", level_id: L["1BAC"], subject_id: S.FR, teacher_id: T.mohcine, weekday: 1, start_time: "18:00", end_time: "20:00", active: true },
  { id: "41000000-0000-4000-8000-000000000022", name: "1BAC Maths", level_id: L["1BAC"], subject_id: S.MATH, teacher_id: T.lamine, weekday: 2, start_time: "18:00", end_time: "20:00", active: true },
  { id: "41000000-0000-4000-8000-000000000023", name: "1BAC PC", level_id: L["1BAC"], subject_id: S.PC, teacher_id: T.raziki, weekday: 3, start_time: "18:00", end_time: "20:00", active: true },
  { id: "41000000-0000-4000-8000-000000000024", name: "1BAC HG", level_id: L["1BAC"], subject_id: S.HG, teacher_id: T.nebrassi, weekday: 4, start_time: "18:00", end_time: "20:00", active: true },
  { id: "41000000-0000-4000-8000-000000000025", name: "1BAC EI", level_id: L["1BAC"], subject_id: S.EI, teacher_id: T.souhaib, weekday: 5, start_time: "18:00", end_time: "20:00", active: true },
  // TCS
  { id: "41000000-0000-4000-8000-000000000031", name: "TCS Maths", level_id: L.TCS, subject_id: S.MATH, teacher_id: T.anouar, weekday: 1, start_time: "17:00", end_time: "19:00", active: true },
  { id: "41000000-0000-4000-8000-000000000032", name: "TCS PC", level_id: L.TCS, subject_id: S.PC, teacher_id: T.anouar, weekday: 3, start_time: "17:00", end_time: "19:00", active: true },
  // 3AC
  { id: "41000000-0000-4000-8000-000000000011", name: "3AC Maths", level_id: L["3AC"], subject_id: S.MATH, teacher_id: T.hicham, weekday: 1, start_time: "16:00", end_time: "18:00", active: true },
  { id: "41000000-0000-4000-8000-000000000012", name: "3AC PC", level_id: L["3AC"], subject_id: S.PC, teacher_id: T.raziki, weekday: 2, start_time: "16:00", end_time: "18:00", active: true },
  { id: "41000000-0000-4000-8000-000000000013", name: "3AC Français", level_id: L["3AC"], subject_id: S.FR, teacher_id: T.balzioui, weekday: 3, start_time: "16:00", end_time: "18:00", active: true },
  { id: "41000000-0000-4000-8000-000000000014", name: "3AC SVT", level_id: L["3AC"], subject_id: S.SVT, teacher_id: T.meryam, weekday: 4, start_time: "16:00", end_time: "18:00", active: true },
];

async function must(label, result) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}

// Désactiver les anciens profs démo
await must(
  "deactivate old",
  await db
    .from("teachers")
    .update({ active: false })
    .in("id", [
      "40000000-0000-4000-8000-000000000001",
      "40000000-0000-4000-8000-000000000002",
      "40000000-0000-4000-8000-000000000003",
      "40000000-0000-4000-8000-000000000004",
      "40000000-0000-4000-8000-000000000005",
      "40000000-0000-4000-8000-000000000006",
    ]),
);

await must("teachers", await db.from("teachers").upsert(teachers, { onConflict: "id" }));
await must("groups", await db.from("groups").upsert(groups, { onConflict: "id" }));

const existing = await must(
  "rules",
  await db.from("share_rules").select("id, level_id, subject_id"),
);
const byKey = new Map(existing.map((rule) => [`${rule.level_id}:${rule.subject_id}`, rule.id]));

for (const share of shares) {
  const key = `${share.level}:${share.subject}`;
  const id = byKey.get(key);
  if (id) {
    await must(
      `update ${key}`,
      await db.from("share_rules").update({ amount_dh: share.amount, configured: true }).eq("id", id),
    );
  } else {
    await must(
      `insert ${key}`,
      await db.from("share_rules").insert({
        level_id: share.level,
        subject_id: share.subject,
        amount_dh: share.amount,
        configured: true,
      }),
    );
  }
}

const [{ count: teacherCount }, rules] = await Promise.all([
  db.from("teachers").select("id", { count: "exact", head: true }).eq("active", true),
  db.from("share_rules").select("amount_dh, configured, levels(code), subjects(code)").eq("configured", true).order("level_id"),
]);

console.log(`OK — ${teacherCount} professeurs actifs.`);
console.log(
  "Parts :",
  (rules.data || []).map((rule) => `${rule.levels?.code} ${rule.subjects?.code}=${rule.amount_dh}`).join(" · "),
);
