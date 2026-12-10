import Link from "next/link";
import { saveSettingsAction, saveShareRuleAction } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getSettings, listAudit, listShareRules } from "@/lib/data";
import { formatDay } from "@/lib/dates";
import { policyLabel } from "@/lib/format";
import type { SharePolicy } from "@/lib/domain/billing";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { StateForm, Submit } from "@/components/ui";

const POLICY_KEYS: SharePolicy[] = [
  "on_enrollment",
  "on_any_payment",
  "on_full_payment",
  "prorata",
];

export default async function SettingsPage() {
  const [{ supabase }, locale] = await Promise.all([requireRoles(["admin"]), getLocale()]);
  const m = getMessages(locale);
  const tag = localeTag(locale);
  const [settings, rules, audit] = await Promise.all([
    getSettings(supabase),
    listShareRules(supabase),
    listAudit(supabase),
  ]);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">{m.pages.settings.kicker}</p>
          <h1>{m.pages.settings.title}</h1>
          <p className="lead">{m.pages.settings.lead}</p>
        </div>
        <Link className="btn-ghost" href="/tarifs">{m.nav.tariffs}</Link>
      </div>
      <section className="card" style={{ marginTop: 8 }}>
        <h2>{m.settings.deadlines}</h2>
        <StateForm action={saveSettingsAction} className="form-grid two">
          <label className="field">{m.settings.dueDay}<input type="number" name="due_day" min={1} max={28} defaultValue={settings.due_day} required /></label>
          <label className="field">{m.settings.sharePolicy}
            <select name="share_policy" defaultValue={settings.share_policy}>
              {POLICY_KEYS.map((value) => (
                <option key={value} value={value}>{m.settings.policies[value]}</option>
              ))}
            </select>
          </label>
          <label className="field">{m.settings.whatsapp}<input name="whatsapp" defaultValue={settings.whatsapp} /></label>
          <Submit>{m.common.save}</Submit>
        </StateForm>
        <p className="muted">{m.settings.currentRule} : {policyLabel(settings.share_policy, locale)}.</p>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.settings.shares}</h2>
        <div className="share-rules">
          {rules.map((rule) => (
            <StateForm key={rule.id} action={saveShareRuleAction} className="share-rule">
              <input type="hidden" name="level_id" value={rule.levelId} />
              <input type="hidden" name="subject_id" value={rule.subjectId} />
              <strong className="share-rule-label">{rule.level?.code} · {rule.subject?.name}</strong>
              <label className="share-rule-amount">
                <span>DH</span>
                <input type="number" name="amount_dh" min={0} defaultValue={rule.amount ?? ""} />
              </label>
              <label className="choice share-rule-check">
                <input type="checkbox" name="configured" defaultChecked={rule.configured} />
                {m.settings.configured}
              </label>
              <Submit variant="btn-ghost">{m.common.save}</Submit>
            </StateForm>
          ))}
        </div>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.settings.journal}</h2>
        {audit.map((entry) => (
          <p key={entry.id} className="muted">{formatDay(entry.created_at.slice(0, 10), tag)} · {entry.action} · {entry.entity}</p>
        ))}
      </section>
    </>
  );
}
