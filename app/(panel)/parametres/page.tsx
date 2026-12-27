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
  on_enrollment: "من نهار يتسجل التلميذ، واخا ما خلّصش.",
  on_any_payment: "غير يخلّص التلميذ شي شوية من الشهر.",
  on_full_payment: "حتى يخلّص التلميذ الشهر كامل.",
  prorata: "على حساب شحال خلّص التلميذ (نص الشهر = نص الحصة).",
};
const LEVEL_ORDER = ["3AC", "TCS", "1BAC", "2BAC"];
const AUDIT_LABELS: Record<string, string> = {
  payment_recorded: "خلاص تسجل",
  payment_voided: "خلاص تلغى",
  student_created: "تلميذ تسجل",
  student_updated: "معلومات تلميذ تبدلو",
  student_archived: "تلميذ خرج من السنتر",
  student_deleted: "تلميذ تمسح",
  student_reduction_applied: "ريدكسيون تزادت",
  student_subject_change: "مادة تبدلات",
  student_subject_change_cancelled: "تبديل المادة تلغى",
  installment_added_month: "شهر تزاد لتلميذ",
  installment_removed_month: "شهر تمسح لتلميذ",
  installment_removed_wrong_start: "شهر تحيد (بداية غالطة)",
  plan_created: "ثمن جديد",
  plan_updated: "ثمن تبدل",
  settings_saved: "الإعدادات تسجلو",
  share_rule_saved: "حصة أستاذ تبدلات",
  student_slot_chosen: "التلميذ ختار الكروب",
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
        <h2 className="set-title">القواعد</h2>
        <StateForm action={saveSettingsAction} className="set-general">
          <label className="set-tile">
            <span className="set-tile-icon"><CalendarClock size={18} aria-hidden="true" /></span>
            <span className="set-tile-label">{m.settings.dueDay}</span>
            <span className="set-tile-help">التلامذ خاصهم يخلصو قبل هاد النهار من كل شهر.</span>
            <span className="set-day">
              <input type="number" name="due_day" min={1} max={28} defaultValue={settings.due_day} required />
              <em>من الشهر</em>
            </span>
          </label>
          <label className="set-tile">
            <span className="set-tile-icon is-green"><MessageCircle size={18} aria-hidden="true" /></span>
            <span className="set-tile-label">{m.settings.whatsapp}</span>
            <span className="set-tile-help">النمرة اللي كتبان للوالدين.</span>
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
            <span className="pill pill-pending">{missing} خاصها تتكتب</span>
          ) : (
            <span className="pill pill-paid">كلشي مكتوب</span>
          )}
        </div>
        <p className="muted set-sub">شحال كياخد الأستاذ على كل تلميذ فالشهر.</p>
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
                      <input type="number" name="amount_dh" min={0} defaultValue={rule.amount ?? ""} aria-label={`حصة ${rule.subject?.name ?? ""}`} />
                      <span aria-hidden="true">درهم</span>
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
        <summary><History size={16} aria-hidden="true" /> {m.settings.journal} <span className="muted">· {audit.length} آخر العمليات</span></summary>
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
