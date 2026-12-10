import Link from "next/link";
import { createPlanAction, createSubjectAction, updatePlanAction } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getLevels, getPlans, getSubjects } from "@/lib/data";
import { formatDh } from "@/lib/format";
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
          <p className="lead">Les matières incluses apparaissent sous chaque formule.</p>
        </div>
        <div className="row">
          <Link className="btn-ghost" href="/parametres">Paramètres du centre</Link>
          <Link className="btn-blue" href={`/tarifs?niveau=${selectedLevel}&nouveau=1`}>Nouvelle formule</Link>
        </div>
      </div>
      <form className="filters" method="get">
        <label className="field">Niveau
          <select name="niveau" defaultValue={selectedLevel}>
            {levels.map((level) => <option key={level.id} value={level.id}>{level.code}</option>)}
          </select>
        </label>
        <button className="btn-blue" type="submit">Filtrer</button>
      </form>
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
      <div className="list">
        {visible.map((plan) => {
          const level = levels.find((item) => item.id === plan.level_id);
          return (
            <article key={plan.id} className="card">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>
                  {level ? <LevelBadge code={level.code} color={level.color} /> : null}
                  <h2 style={{ marginTop: 8 }}>{plan.name}</h2>
                  <p className="muted">{plan.subjects.map((subject) => subject.name).join(", ") || "Aucune matière"}</p>
                </div>
                <strong className="money">{formatDh(plan.price_dh)}</strong>
              </div>
              <StateForm action={updatePlanAction} className="row" >
                <input type="hidden" name="plan_id" value={plan.id} />
                <label className="field">Prix<input type="number" name="price_dh" min={1} defaultValue={plan.price_dh} required /></label>
                <label className="choice"><input type="checkbox" name="active" defaultChecked={plan.active} /> Active</label>
                <Submit variant="btn-ghost">Mettre à jour</Submit>
              </StateForm>
            </article>
          );
        })}
      </div>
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