import Link from "next/link";
import { CalendarClock, History, MessageCircle, Percent, Tag } from "lucide-react";
import { saveSettingsAction, saveShareRuleAction } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getSettings, listAudit, listShareRules } from "@/lib/data";
import { formatDay } from "@/lib/dates";
import { levelLabel } from "@/lib/format";
import type { SharePolicy } from "@/lib/domain/billing";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { StateForm, Submit } from "@/components/ui";

const POLICY_KEYS: SharePolicy[] = ["on_enrollment", "on_any_payment", "on_full_payment", "prorata"];
const POLICY_HINTS: Record<SharePolicy, string> = {
  on_enrollment: "Dès que l'élève est inscrit, même sans paiement.",
  on_any_payment: "Dès que l'élève paie une partie du mois.",
  on_full_payment: "Seulement quand le mois est payé en entier.",
  prorata: "Selon la part payée du mois (50 % payé → 50 % de la part).",
};
const LEVEL_ORDER = ["3AC", "TCS", "1BAC", "2BAC"];
const AUDIT_LABELS: Record<string, string> = {
  payment_recorded: "Paiement encaissé",
  payment_voided: "Paiement annulé",
  student_created: "Élève inscrit",
  student_updated: "Fiche élève modifiée",
  student_archived: "Élève archivé",
  student_deleted: "Élève supprimé",
  student_reduction_applied: "Réduction appliquée",
  student_subject_change: "Matière changée",
  student_subject_change_cancelled: "Changement de matière annulé",
  installment_added_month: "Mois ajouté à un élève",
  installment_removed_month: "Mois supprimé à un élève",
  installment_removed_wrong_start: "Mois retiré (mauvais début)",
  plan_created: "Tarif créé",
  plan_updated: "Tarif modifié",
  settings_saved: "Paramètres enregistrés",
  share_rule_saved: "Part professeur modifiée",
};

export default async function SettingsPage() {
  const [{ supabase }, locale] = await Promise.all([requireRoles(["admin"]), getLocale()]);
  const m = getMessages(locale);
  const tag = localeTag(locale);
  const [settings, rules, audit] = await Promise.all([getSettings(supabase), listShareRules(supabase), listAudit(supabase)]);

  const groups = new Map<string, typeof rules>();
  rules.forEach((rule) => {
    const code = rule.level?.code ?? "?";
    groups.set(code, [...(groups.get(code) ?? []), rule]);
  });
  const levels = [...groups.keys()].sort(
    (a, b) => (LEVEL_ORDER.indexOf(a) + 1 || 99) - (LEVEL_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b),
  );
  const missing = rules.filter((rule) => !rule.configured).length;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">{m.pages.settings.kicker}</p>
          <h1>{m.pages.settings.title}</h1>
          <p className="lead">{m.pages.settings.lead}</p>
        </div>
        <Link className="btn-ghost" href="/tarifs"><Tag size={15} aria-hidden="true" /> {m.nav.tariffs}</Link>
      </div>

      <section className="card set-section">
        <h2 className="set-title">Règles générales</h2>
        <StateForm action={saveSettingsAction} className="set-general">
          <label className="set-tile">
            <span className="set-tile-icon"><CalendarClock size={18} aria-hidden="true" /></span>
            <span className="set-tile-label">{m.settings.dueDay}</span>
            <span className="set-tile-help">Les élèves doivent payer avant ce jour de chaque mois.</span>
            <span className="set-day">
              <input type="number" name="due_day" min={1} max={28} defaultValue={settings.due_day} required />
              <em>du mois</em>
            </span>
          </label>
          <label className="set-tile">
            <span className="set-tile-icon is-green"><MessageCircle size={18} aria-hidden="true" /></span>
            <span className="set-tile-label">{m.settings.whatsapp}</span>
            <span className="set-tile-help">Numéro affiché dans les messages envoyés aux parents.</span>
            <input name="whatsapp" defaultValue={settings.whatsapp} placeholder="06 00 00 00 00" />
          </label>
          <fieldset className="set-policy">
            <legend><Percent size={16} aria-hidden="true" /> {m.settings.sharePolicy}</legend>
            <div className="set-policy-grid">
              {POLICY_KEYS.map((value) => (
                <label key={value} className="set-policy-choice">
                  <input type="radio" name="share_policy" value={value} defaultChecked={settings.share_policy === value} />
                  <span className="set-policy-card">
                    <strong>{m.settings.policies[value]}</strong>
                    <span>{POLICY_HINTS[value]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="set-save"><Submit>{m.common.save}</Submit></div>
        </StateForm>
      </section>

      <section className="card set-section">
        <div className="set-title-row">
          <h2 className="set-title">{m.settings.shares}</h2>
          {missing > 0 ? (
            <span className="pill pill-pending">{missing} à renseigner</span>
          ) : (
            <span className="pill pill-paid">Tout est renseigné</span>
          )}
        </div>
        <p className="muted set-sub">Montant donné au professeur par élève et par mois.</p>
        <div className="set-levels">
          {levels.map((code) => (
            <div key={code} className="set-level">
              <h3 className="set-level-title"><span className="set-level-code">{code}</span> {levelLabel(code, locale)}</h3>
              {(groups.get(code) ?? [])
                .slice()
                .sort((a, b) => (a.subject?.name ?? "").localeCompare(b.subject?.name ?? "", "fr"))
                .map((rule) => (
                  <StateForm key={rule.id} action={saveShareRuleAction} className={rule.configured ? "set-rule" : "set-rule is-missing"}>
                    <input type="hidden" name="level_id" value={rule.levelId} />
                    <input type="hidden" name="subject_id" value={rule.subjectId} />
                    <span className="set-rule-name">{rule.subject?.name}</span>
                    <label className="set-money">
                      <input type="number" name="amount_dh" min={0} defaultValue={rule.amount ?? ""} aria-label={`Part ${rule.subject?.name ?? ""}`} />
                      <span aria-hidden="true">DH</span>
                    </label>
                    <label className="tariff-switch" title={m.settings.configured}>
                      <input type="checkbox" name="configured" defaultChecked={rule.configured} />
                      <span className="tariff-switch-track" aria-hidden="true"><span /></span>
                      <span className="set-switch-text">{m.settings.configured}</span>
                    </label>
                    <Submit variant="btn-ghost set-rule-save">{m.common.save}</Submit>
                  </StateForm>
                ))}
            </div>
          ))}
        </div>
      </section>

      <details className="card set-section set-journal">
        <summary><History size={16} aria-hidden="true" /> {m.settings.journal} <span className="muted">· {audit.length} dernières actions</span></summary>
        <ol className="set-timeline">
          {audit.map((entry) => (
            <li key={entry.id}>
              <span className="set-dot" aria-hidden="true" />
              <strong>{AUDIT_LABELS[entry.action] ?? entry.action}</strong>
              <span className="muted">{formatDay(entry.created_at.slice(0, 10), tag)}</span>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
