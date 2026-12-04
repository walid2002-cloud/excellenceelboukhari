import {
  createPlanAction,
  createSubjectAction,
  saveSettingsAction,
  saveShareRuleAction,
  updatePlanAction,
} from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getLevels, getPlans, getSettings, getSubjects, listAudit, listShareRules } from "@/lib/data";
import { formatDh, policyLabel } from "@/lib/format";
import { SHARE_POLICY_LABELS } from "@/lib/domain/billing";
import { LevelBadge, StateForm, Submit } from "@/components/ui";

export default async function SettingsPage() {
  const { supabase } = await requireRoles(["admin"]);
  const [levels, plans, subjects, settings, rules, audit] = await Promise.all([
    getLevels(supabase),
    getPlans(supabase),
    getSubjects(supabase),
    getSettings(supabase),
    listShareRules(supabase),
    listAudit(supabase),
  ]);
  return (
    <>
      <p className="kicker">Administration</p>
      <h1>Paramètres</h1>
      <p className="lead">Un changement de catalogue ne recalcule pas les échéances déjà créées.</p>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Échéances et parts</h2>
        <StateForm action={saveSettingsAction} className="form-grid two">
          <label className="field">Jour d'échéance<input type="number" name="due_day" min={1} max={28} defaultValue={settings.due_day} required /></label>
          <label className="field">La part professeur devient payable
            <select name="share_policy" defaultValue={settings.share_policy}>
              {Object.entries(SHARE_POLICY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">WhatsApp<input name="whatsapp" defaultValue={settings.whatsapp} /></label>
          <Submit>Enregistrer</Submit>
        </StateForm>
        <p className="muted">Règle actuelle : {policyLabel(settings.share_policy)}. Pour le 2BAC, la part calculée reste 150 DH par élève inscrit à la matière, pack compris.</p>
      </section>
      {levels.map((level) => {
        const levelPlans = plans.filter((plan) => plan.level_id === level.id);
        return (
          <section key={level.id} className="card" style={{ marginTop: 16 }}>
            <LevelBadge code={level.code} color={level.color} />
            <h2>{level.name}</h2>
            {levelPlans.length === 0 ? (
              <div className="callout"><strong>Tarifs à renseigner</strong><p>Aucune formule pour ce niveau. Ajoutez les matières et les packs ci-dessous.</p></div>
            ) : levelPlans.map((plan) => (
              <StateForm key={plan.id} action={updatePlanAction} className="row">
                <input type="hidden" name="plan_id" value={plan.id} />
                <strong style={{ flex: 1 }}>{plan.name}<br /><span className="muted">{plan.subjects.map((subject) => subject.name).join(", ")}</span></strong>
                <label className="field">Prix<input type="number" name="price_dh" min={1} defaultValue={plan.price_dh} required /></label>
                <label className="choice"><input type="checkbox" name="active" defaultChecked={plan.active} /> Active</label>
                <Submit variant="btn-ghost">Mettre à jour</Submit>
              </StateForm>
            ))}
            <StateForm action={createPlanAction} className="form-grid">
              <input type="hidden" name="level_id" value={level.id} />
              <label className="field">Nouvelle formule<input name="name" placeholder={level.code === "TCS" ? "Ex. Mathématiques" : "Nom"} required /></label>
              <label className="field">Type
                <select name="kind"><option value="subject">Matière</option><option value="pack">Pack</option></select>
              </label>
              <label className="field">Prix DH<input type="number" name="price_dh" min={1} required /></label>
              <div className="list">
                {subjects.map((subject) => (
                  <label key={subject.id} className="choice"><input type="checkbox" name="subject_id" value={subject.id} />{subject.name}</label>
                ))}
              </div>
              <Submit>Ajouter la formule</Submit>
            </StateForm>
          </section>
        );
      })}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Parts par matière</h2>
        {rules.map((rule) => (
          <StateForm key={rule.id} action={saveShareRuleAction} className="row">
            <input type="hidden" name="level_id" value={rule.levelId} />
            <input type="hidden" name="subject_id" value={rule.subjectId} />
            <strong style={{ flex: 1 }}>{rule.level?.code} · {rule.subject?.name}</strong>
            <label className="field">DH<input type="number" name="amount_dh" min={0} defaultValue={rule.amount ?? ""} /></label>
            <label className="choice"><input type="checkbox" name="configured" defaultChecked={rule.configured} /> Renseignée</label>
            <Submit variant="btn-ghost">Enregistrer</Submit>
          </StateForm>
        ))}
        {rules.some((rule) => !rule.configured) ? <p className="muted">Les lignes non cochées restent signalées comme manquantes sur les relevés.</p> : null}
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Nouvelle matière</h2>
        <StateForm action={createSubjectAction} className="form-grid two">
          <label className="field">Code<input name="code" required /></label>
          <label className="field">Nom<input name="name" required /></label>
          <Submit>Ajouter</Submit>
        </StateForm>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Journal</h2>
        {audit.map((entry) => (
          <p key={entry.id} className="muted">{new Date(entry.created_at).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca" })} · {entry.action}</p>
        ))}
      </section>
      <p className="muted">Exemple de prix en vigueur : pack 3AC {formatDh(500)}, pack 1BAC lettres {formatDh(600)}, pack 2BAC {formatDh(700)}.</p>
    </>
  );
}
