import "server-only";

import { clearRefCache, getPlans, type Level, type Plan } from "@/lib/data";
import { missingCombos, type Combo } from "@/lib/domain/combos";
import { createAdminClient } from "@/lib/supabase/admin";

/** Ajoute une formule dans la base. Renvoie null si elle y est déjà (deux pages ouvertes en même temps). */
export async function addCombo(levelId: string, combo: Combo, price: number, actorId: string): Promise<string | null> {
  const db = createAdminClient();
  const plan = await db.from("plans").insert({ level_id: levelId, name: combo.name, kind: "pack", price_dh: price }).select("id").single();
  if (plan.error) {
    if (plan.error.code === "23505") return null;
    throw new Error(plan.error.message);
  }
  const id = plan.data.id as string;
  const subjects = await db.from("plan_subjects").insert(combo.subjectIds.map((subject_id) => ({ plan_id: id, subject_id })));
  if (subjects.error) {
    await db.from("plans").delete().eq("id", id);
    throw new Error(subjects.error.message);
  }
  await db.from("audit_log").insert({ actor_id: actorId, action: "plan_created", entity: "plans", entity_id: id, details: { price_dh: price, name: combo.name } });
  return id;
}

/** Les formules, avec toutes les paires de matières : celles qui manquent entrent dans la base à la somme des deux prix. */
export async function plansWithPairs(db: Parameters<typeof getPlans>[0], levels: Level[], actorId: string): Promise<Plan[]> {
  const pairsOf = (plans: Plan[]) => levels.flatMap((level) => missingCombos(plans.filter((plan) => plan.level_id === level.id)).filter((combo) => combo.subjectIds.length === 2).map((combo) => ({ level, combo })));
  const plans = await getPlans(db);
  if (pairsOf(plans).length === 0) return plans;
  try {
    // La mémoire du serveur peut dater : on relit avant d'écrire. Par l'autre client, car une même lecture n'est faite qu'une fois par page.
    clearRefCache();
    const now = await getPlans(createAdminClient());
    const added: Plan[] = [];
    for (const { level, combo } of pairsOf(now)) {
      const id = await addCombo(level.id, combo, combo.sum, actorId);
      const subjects = now.filter((plan) => plan.level_id === level.id && plan.kind === "subject" && combo.subjectIds.includes(plan.subjects[0]?.id)).map((plan) => plan.subjects[0]);
      if (id) added.push({ id, level_id: level.id, name: combo.name, kind: "pack", price_dh: combo.sum, active: true, subjects });
    }
    clearRefCache();
    return [...now, ...added];
  } catch (error) {
    // L'inscription doit rester possible même si une formule n'entre pas.
    console.error("Combinaisons :", error instanceof Error ? error.message : error);
    return plans;
  }
}
