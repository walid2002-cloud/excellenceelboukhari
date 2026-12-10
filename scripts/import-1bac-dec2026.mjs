/**
 * Import 1BAC décembre 2026 depuis le fichier Excel (déjà encaissés).
 * Usage: node scripts/import-1bac-dec2026.mjs [chemin.xlsx]
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import XLSX from "xlsx";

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
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Clés Supabase absentes.");
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const LEVEL_1BAC = "10000000-0000-4000-8000-000000000003";
const MONTH = "2026-12-01";
const DUE = "2026-12-05";

const S = {
  MATH: "20000000-0000-4000-8000-000000000001",
  PC: "20000000-0000-4000-8000-000000000002",
  FR: "20000000-0000-4000-8000-000000000003",
  HG: "20000000-0000-4000-8000-000000000005",
  EI: "20000000-0000-4000-8000-000000000006",
};

const G = {
  FR: "41000000-0000-4000-8000-000000000021",
  MATH: "41000000-0000-4000-8000-000000000022",
  PC: "41000000-0000-4000-8000-000000000023",
  HG: "41000000-0000-4000-8000-000000000024",
  EI: "41000000-0000-4000-8000-000000000025",
};

/** Offres utilisées dans Paiement + PACK 5M (Param Excel). */
const PLAN = {
  FR: { id: "30000000-0000-4000-8000-000000000011", price: 300, subjects: [S.FR], groups: [G.FR], kind: "subject" },
  MATH: { id: "30000000-0000-4000-8000-000000000012", price: 250, subjects: [S.MATH], groups: [G.MATH], kind: "subject" },
  PC: { id: "30000000-0000-4000-8000-000000000013", price: 200, subjects: [S.PC], groups: [G.PC], kind: "subject" },
  HG: { id: "30000000-0000-4000-8000-000000000014", price: 150, subjects: [S.HG], groups: [G.HG], kind: "subject" },
  EI: { id: "30000000-0000-4000-8000-000000000015", price: 150, subjects: [S.EI], groups: [G.EI], kind: "subject" },
  "MATH + FR": {
    id: "30000000-0000-4000-8000-0000000000a1",
    price: 550,
    subjects: [S.MATH, S.FR],
    groups: [G.MATH, G.FR],
    kind: "pack",
  },
  "PC + FR": {
    id: "30000000-0000-4000-8000-0000000000a2",
    price: 500,
    subjects: [S.PC, S.FR],
    groups: [G.PC, G.FR],
    kind: "pack",
  },
  "MATH + PC + FR": {
    id: "30000000-0000-4000-8000-000000000016",
    price: 700,
    subjects: [S.MATH, S.PC, S.FR],
    groups: [G.MATH, G.PC, G.FR],
    kind: "pack",
  },
  "PACK 5M": {
    id: "30000000-0000-4000-8000-000000000018",
    price: 1000,
    subjects: [S.MATH, S.PC, S.FR, S.HG, S.EI],
    groups: [G.MATH, G.PC, G.FR, G.HG, G.EI],
    kind: "pack",
  },
};

const SHARES = [
  { subject_id: S.MATH, amount: 150 },
  { subject_id: S.PC, amount: 100 },
  { subject_id: S.FR, amount: 200 },
  { subject_id: S.HG, amount: 85 },
  { subject_id: S.EI, amount: 100 },
];

const xlsxPath = process.argv[2] || "/Users/walidboudarra/Downloads/1BAC DEC 2026.xlsx";

function titleCase(value) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function splitName(raw) {
  const clean = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!clean) return null;
  const parts = clean.split(" ");
  if (parts.length === 1) return { first: titleCase(parts[0]), last: titleCase(parts[0]) };
  return {
    first: titleCase(parts.slice(0, -1).join(" ")),
    last: titleCase(parts[parts.length - 1]),
  };
}

function paidOnFrom(value) {
  const n = Number(value);
  if (Number.isFinite(n) && n >= 1 && n <= 28) {
    return `2026-12-${String(n).padStart(2, "0")}`;
  }
  if (Number.isFinite(n) && n > 40000) {
    const epoch = Date.UTC(1899, 11, 30);
    const d = new Date(epoch + n * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return DUE;
}

function sid(n) {
  return `e1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}
function eid(n) {
  return `e2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}
function iid(n) {
  return `e3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}
function pid(n) {
  return `e4000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

async function must(label, result) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}

async function upsertPlan(label, plan) {
  await must(
    `plan ${label}`,
    await db.from("plans").upsert({
      id: plan.id,
      level_id: LEVEL_1BAC,
      name: label,
      kind: plan.kind,
      price_dh: plan.price,
      active: true,
    }),
  );
  await must(`plan_subjects clear ${label}`, await db.from("plan_subjects").delete().eq("plan_id", plan.id));
  await must(
    `plan_subjects ${label}`,
    await db.from("plan_subjects").insert(plan.subjects.map((subject_id) => ({ plan_id: plan.id, subject_id }))),
  );
}

for (const [label, plan] of Object.entries(PLAN)) {
  await upsertPlan(label, plan);
}

// Ancienne offre littéraire non utilisée dans l'Excel → inactive
await must(
  "deactivate old lit pack",
  await db
    .from("plans")
    .update({ active: false, name: "FR + HG + EI (ancien)" })
    .eq("id", "30000000-0000-4000-8000-000000000017"),
);

for (const share of SHARES) {
  const existing = await must(
    "share lookup",
    await db
      .from("share_rules")
      .select("id")
      .eq("level_id", LEVEL_1BAC)
      .eq("subject_id", share.subject_id)
      .maybeSingle(),
  );
  if (existing?.id) {
    await must(
      "share update",
      await db
        .from("share_rules")
        .update({ amount_dh: share.amount, configured: true })
        .eq("id", existing.id),
    );
  } else {
    await must(
      "share insert",
      await db.from("share_rules").insert({
        level_id: LEVEL_1BAC,
        subject_id: share.subject_id,
        amount_dh: share.amount,
        configured: true,
      }),
    );
  }
}

const wb = XLSX.readFile(xlsxPath);
const sheet = wb.Sheets["💲Paiement"] || wb.Sheets[wb.SheetNames.find((n) => /paiement/i.test(n)) || wb.SheetNames[0]];
const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: null });

const students = [];
const skipped = [];
for (const row of rawRows) {
  const full = row["Nom et Prénom"];
  const matiere = row["Matière"];
  const etat = row["Etat"];
  if (!full || !matiere || !etat) continue;
  if (String(etat).trim().toLowerCase() !== "payé" && String(etat).trim().toLowerCase() !== "paye") {
    skipped.push({ full, reason: `etat=${etat}` });
    continue;
  }
  const key = String(matiere).trim();
  const plan = PLAN[key];
  if (!plan) {
    skipped.push({ full, reason: `matière inconnue: ${matiere}` });
    continue;
  }
  const name = splitName(full);
  if (!name) continue;
  const reduction = Math.max(0, Number(row["Réduction"] || 0) || 0);
  const amount = Math.max(1, plan.price - reduction);
  const phone = String(row.wtsp || row["N° Telephone"] || "").trim() || null;
  students.push({
    n: students.length + 1,
    ...name,
    matiere: key,
    planId: plan.id,
    groups: plan.groups,
    amount,
    reduction,
    phone,
    paidOn: paidOnFrom(row["Date de paiement"]),
  });
}

if (!students.length) {
  console.error("Aucun élève trouvé dans le fichier.");
  process.exit(1);
}

console.log(`Import de ${students.length} élèves 1BAC (décembre 2026, déjà payés)…`);
if (skipped.length) console.log("Ignorés:", skipped);

const ids = students.map((s) => sid(s.n));
await must("cleanup payments", await db.from("payments").delete().in("student_id", ids));
await must("cleanup installments", await db.from("installments").delete().in("student_id", ids));
await must("cleanup members", await db.from("group_members").delete().in("student_id", ids));
await must("cleanup enrollments", await db.from("enrollments").delete().in("student_id", ids));
await must("cleanup students", await db.from("students").delete().in("id", ids));

await must(
  "students",
  await db.from("students").insert(
    students.map((s) => ({
      id: sid(s.n),
      first_name: s.first,
      last_name: s.last,
      level_id: LEVEL_1BAC,
      parent_phone: s.phone,
      enrolled_on: MONTH,
      status: "active",
      notes: s.reduction > 0 ? `Import Excel · réduction ${s.reduction} DH` : "Import Excel 1BAC déc. 2026",
    })),
  ),
);

await must(
  "enrollments",
  await db.from("enrollments").insert(
    students.map((s) => ({
      id: eid(s.n),
      student_id: sid(s.n),
      plan_id: s.planId,
      monthly_amount_dh: s.amount,
      start_month: MONTH,
    })),
  ),
);

await must(
  "installments",
  await db.from("installments").insert(
    students.map((s) => ({
      id: iid(s.n),
      enrollment_id: eid(s.n),
      student_id: sid(s.n),
      period_month: MONTH,
      due_date: DUE,
      amount_due_dh: s.amount,
    })),
  ),
);

await must(
  "payments",
  await db.from("payments").insert(
    students.map((s) => ({
      id: pid(s.n),
      student_id: sid(s.n),
      installment_id: iid(s.n),
      amount_dh: s.amount,
      method: "cash",
      paid_on: s.paidOn,
      receipt_number: `REC-1BAC-2026-12-${String(s.n).padStart(3, "0")}`,
      idempotency_key: pid(s.n),
      notes: `Import Excel · ${s.matiere}${s.reduction ? ` · -${s.reduction} DH` : ""}`,
    })),
  ),
);

const members = students.flatMap((s) =>
  s.groups.map((groupId) => ({
    student_id: sid(s.n),
    group_id: groupId,
    joined_on: MONTH,
  })),
);
await must("group_members", await db.from("group_members").insert(members));

const byMatiere = {};
let total = 0;
for (const s of students) {
  byMatiere[s.matiere] = (byMatiere[s.matiere] || 0) + 1;
  total += s.amount;
}

console.log("OK");
console.log("Par formule:", byMatiere);
console.log(`Total encaissé: ${total} DH`);
console.log(`${students.length} élèves · ${students.length} paiements.`);
