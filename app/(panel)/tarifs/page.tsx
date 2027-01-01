import Link from "next/link";
import { createPlanAction, createSubjectAction, updatePlanAction } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getLevels, getSubjects } from "@/lib/data";
import { MissingTrios } from "@/components/missing-trios";
import { plansWithPairs } from "@/lib/combos";
import { missingCombos } from "@/lib/domain/combos";
import { formatDh, levelLabel } from "@/lib/format";
import { LevelBadge, StateForm, Submit } from "@/components/ui";

export default async function TariffsPage({
  searchParams,
}: {
  searchParams: Promise<{ niveau?: string; nouveau?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin"]);
  const params = await searchParams;
  const [levels, subjects] = await Promise.all([getLevels(supabase), getSubjects(supabase)]);
  const plans = await plansWithPairs(supabase, levels, profile.id);
  const selectedLevel = params.niveau || levels[0]?.id || "";
  const visible = plans.filter((plan) => !selectedLevel || plan.level_id === selectedLevel);
  const trios = missingCombos(visible);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">التسيير</p>
          <h1>الأثمنة</h1>
          <p className="lead">ختار المستوى، بدّل الثمن وكليكي «سجّل». الثمن الجديد كيخدم غير مع التلامذ الجداد.</p>
        </div>
        <div className="row">
          <Link className="btn-ghost" href="/parametres">إعدادات Centre</Link>
          <Link className="btn-blue" href={`/tarifs?niveau=${selectedLevel}&nouveau=1`}>زيد عرض</Link>
        </div>
      </div>
      <nav className="tariff-tabs" aria-label="المستوى">
        {levels.map((level) => (
          <Link
            key={level.id}
            href={`/tarifs?niveau=${level.id}`}
            className={level.id === selectedLevel ? "tariff-tab active" : "tariff-tab"}
            aria-current={level.id === selectedLevel ? "page" : undefined}
          >
            <LevelBadge code={level.code} color={level.color} />
            <span>{levelLabel(level.code)}</span>
            <em>{plans.filter((plan) => plan.level_id === level.id).length}</em>
          </Link>
        ))}
      </nav>
      {params.nouveau === "1" ? (
        <section className="compact-form">
          <h2>زيد عرض</h2>
          <StateForm action={createPlanAction} className="form-grid">
            <input type="hidden" name="level_id" value={selectedLevel} />
            <label className="field">السمية<input name="name" required /></label>
            <label className="field">النوع
              <select name="kind"><option value="subject">المادة</option><option value="pack">باك</option></select>
            </label>
            <label className="field">الثمن بالدرهم<input type="number" name="price_dh" min={1} required /></label>
            <div className="list">
              {subjects.map((subject) => (
                <label key={subject.id} className="choice"><input type="checkbox" name="subject_id" value={subject.id} />{subject.name}</label>
              ))}
            </div>
            <Submit>زيد</Submit>
          </StateForm>
        </section>
      ) : null}
      {(["subject", "pack"] as const).map((kind) => {
        const items = visible.filter((plan) => plan.kind === kind).sort((a, b) => Number(b.active) - Number(a.active) || a.price_dh - b.price_dh);
        if (items.length === 0) return null;
        return (
          <section key={kind} className="tariff-section">
            <h2 className="tariff-section-title">
              {kind === "subject" ? "المواد وحدة بوحدة" : "الباكات"} <span className="muted">{items.length}</span>
            </h2>
            <div className="tariff-grid">
              {items.map((plan) => (
                <article key={plan.id} className={plan.active ? "tariff-card" : "tariff-card is-off"}>
                  <div className="tariff-card-top">
                    <div className="tariff-card-name">
                      <strong>{plan.name}</strong>
                      {!plan.active ? <span className="pill pill-pending">واقفة</span> : null}
                    </div>
                    <span className="tariff-price">{formatDh(plan.price_dh)}</span>
                  </div>
                  <div className="tariff-subjects">
                    {plan.subjects.length > 0 ? (
                      plan.subjects.map((subject) => <span key={subject.id} className="tariff-subject">{subject.name}</span>)
                    ) : (
                      <span className="muted">بلا مادة</span>
                    )}
                  </div>
                  <StateForm action={updatePlanAction} className="tariff-edit">
                    <input type="hidden" name="plan_id" value={plan.id} />
                    <label className="tariff-price-input">
                      <span className="sr-only">الثمن</span>
                      <input type="number" name="price_dh" min={1} defaultValue={plan.price_dh} required />
                      <span aria-hidden="true">درهم</span>
                    </label>
                    <label className="tariff-switch">
                      <input type="checkbox" name="active" defaultChecked={plan.active} />
                      <span className="tariff-switch-track" aria-hidden="true"><span /></span>
                      <span>خدامة</span>
                    </label>
                    <Submit variant="btn-ghost">سجّل</Submit>
                  </StateForm>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      {trios.length > 0 ? (
        <section className="tariff-section">
          <h2 className="tariff-section-title">ناقصهم الثمن <span className="muted">{trios.length}</span></h2>
          <MissingTrios key={selectedLevel} levelId={selectedLevel} combos={trios} />
        </section>
      ) : null}
      {visible.length === 0 ? <p className="muted">ما كاين حتى عرض فهاد المستوى.</p> : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>زيد مادة</h2>
        <StateForm action={createSubjectAction} className="form-grid two">
          <label className="field">الكود<input name="code" required /></label>
          <label className="field">السمية<input name="name" required /></label>
          <Submit variant="btn-ghost">زيد</Submit>
        </StateForm>
      </section>
    </>
  );
}