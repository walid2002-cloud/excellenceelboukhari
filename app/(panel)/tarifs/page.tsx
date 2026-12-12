import Link from "next/link";
import { createPlanAction, createSubjectAction, updatePlanAction } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getLevels, getPlans, getSubjects } from "@/lib/data";
import { formatDh, levelLabel } from "@/lib/format";
import { LevelBadge, StateForm, Submit } from "@/components/ui";

export default async function TariffsPage({
  searchParams,
}: {
  searchParams: Promise<{ niveau?: string; nouveau?: string }>;
}) {
  const { supabase } = await requireRoles(["admin"]);
  const params = await searchParams;
  const [levels, plans, subjects] = await Promise.all([getLevels(supabase), getPlans(supabase), getSubjects(supabase)]);
  const selectedLevel = params.niveau || levels[0]?.id || "";
  const visible = plans.filter((plan) => !selectedLevel || plan.level_id === selectedLevel);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Administration</p>
          <h1>Tarifs et packs</h1>
          <p className="lead">Choisissez un niveau, changez un prix puis « Enregistrer ». Un nouveau prix s\u2019applique aux nouvelles inscriptions.</p>
        </div>
        <div className="row">
          <Link className="btn-ghost" href="/parametres">Paramètres du centre</Link>
          <Link className="btn-blue" href={`/tarifs?niveau=${selectedLevel}&nouveau=1`}>Nouvelle formule</Link>
        </div>
      </div>
      <nav className="tariff-tabs" aria-label="Niveau">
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
          <h2>Nouvelle formule</h2>
          <StateForm action={createPlanAction} className="form-grid">
            <input type="hidden" name="level_id" value={selectedLevel} />
            <label className="field">Nom<input name="name" required /></label>
            <label className="field">Type
              <select name="kind"><option value="subject">Matière</option><option value="pack">Pack</option></select>
            </label>
            <label className="field">Prix DH<input type="number" name="price_dh" min={1} required /></label>
            <div className="list">
              {subjects.map((subject) => (
                <label key={subject.id} className="choice"><input type="checkbox" name="subject_id" value={subject.id} />{subject.name}</label>
              ))}
            </div>
            <Submit>Ajouter</Submit>
          </StateForm>
        </section>
      ) : null}
      {(["subject", "pack"] as const).map((kind) => {
        const items = visible.filter((plan) => plan.kind === kind).sort((a, b) => Number(b.active) - Number(a.active) || a.price_dh - b.price_dh);
        if (items.length === 0) return null;
        return (
          <section key={kind} className="tariff-section">
            <h2 className="tariff-section-title">
              {kind === "subject" ? "Matières à l'unité" : "Packs"} <span className="muted">{items.length}</span>
            </h2>
            <div className="tariff-grid">
              {items.map((plan) => (
                <article key={plan.id} className={plan.active ? "tariff-card" : "tariff-card is-off"}>
                  <div className="tariff-card-top">
                    <div className="tariff-card-name">
                      <strong>{plan.name}</strong>
                      {!plan.active ? <span className="pill pill-pending">Désactivée</span> : null}
                    </div>
                    <span className="tariff-price">{formatDh(plan.price_dh)}</span>
                  </div>
                  <div className="tariff-subjects">
                    {plan.subjects.length > 0 ? (
                      plan.subjects.map((subject) => <span key={subject.id} className="tariff-subject">{subject.name}</span>)
                    ) : (
                      <span className="muted">Aucune matière</span>
                    )}
                  </div>
                  <StateForm action={updatePlanAction} className="tariff-edit">
                    <input type="hidden" name="plan_id" value={plan.id} />
                    <label className="tariff-price-input">
                      <span className="sr-only">Prix</span>
                      <input type="number" name="price_dh" min={1} defaultValue={plan.price_dh} required />
                      <span aria-hidden="true">DH</span>
                    </label>
                    <label className="tariff-switch">
                      <input type="checkbox" name="active" defaultChecked={plan.active} />
                      <span className="tariff-switch-track" aria-hidden="true"><span /></span>
                      <span>Active</span>
                    </label>
                    <Submit variant="btn-ghost">Enregistrer</Submit>
                  </StateForm>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      {visible.length === 0 ? <p className="muted">Aucune formule pour ce niveau.</p> : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Nouvelle matière</h2>
        <StateForm action={createSubjectAction} className="form-grid two">
          <label className="field">Code<input name="code" required /></label>
          <label className="field">Nom<input name="name" required /></label>
          <Submit variant="btn-ghost">Ajouter</Submit>
        </StateForm>
      </section>
    </>
  );
}