import Link from "next/link";
import { saveTeacher } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { getSettings, getTeacherReport, listTeachers } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, policyLabel } from "@/lib/format";
import { PayoutForm } from "@/components/payout-form";
import { StateForm, Submit } from "@/components/ui";

export default async function TeachersPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireRoles(["admin", "associate"]);
  const month = parseMonth((await searchParams).mois);
  const [report, teachers, settings] = await Promise.all([
    getTeacherReport(supabase, month),
    listTeachers(supabase),
    getSettings(supabase),
  ]);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Rémunération</p>
          <h1>Professeurs</h1>
          <p className="lead">{formatMonth(month)} · {policyLabel(settings.share_policy)}</p>
        </div>
        <a className="btn-ghost" href={`/api/reports/professeur?mois=${monthInputValue(month)}`}>Exporter</a>
      </div>
      <form className="row" method="get">
        <label className="field">Mois<input type="month" name="mois" defaultValue={monthInputValue(month)} /></label>
        <button className="btn-blue" type="submit">Afficher</button>
      </form>
      {report.missing.length > 0 ? (
        <div className="callout">
          <strong>Règles manquantes</strong>
          <p>{report.missing.map((item) => `${item.levelCode} · ${item.subjectName}`).join(" · ")}. L'administrateur les renseigne dans Paramètres. Le 2BAC est déjà à 150 DH par élève et par matière, avec ou sans pack.</p>
        </div>
      ) : null}
      <div className="grid-stats" style={{ marginBottom: 16 }}>
        <article className="card"><p className="stat-label">Calculé</p><p className="stat-value">{formatDh(report.totals.calculated)}</p></article>
        <article className="card"><p className="stat-label">Payable</p><p className="stat-value">{formatDh(report.totals.payable)}</p></article>
        <article className="card"><p className="stat-label">Versé</p><p className="stat-value">{formatDh(report.totals.paid)}</p></article>
        <article className="card"><p className="stat-label">Reste à verser</p><p className="stat-value">{formatDh(report.totals.remaining)}</p></article>
      </div>
      <div className="list">
        {report.teachers.map((teacher) => (
          <Link key={teacher.id} href={`/professeurs/${teacher.id}?mois=${monthInputValue(month)}`} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{teacher.name}</strong></p>
              <p className="muted">Calculé {formatDh(teacher.calculated)} · versé {formatDh(teacher.paid)}</p>
            </div>
            <span className="money">{formatDh(teacher.remaining)}</span>
          </Link>
        ))}
      </div>
      {profile.role === "admin" ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>Ajouter un professeur</h2>
          <StateForm action={saveTeacher} className="form-grid two">
            <label className="field">Nom<input name="full_name" required /></label>
            <label className="field">Téléphone<input name="phone" /></label>
            <Submit>Enregistrer</Submit>
          </StateForm>
          <h2>Enregistrer un versement</h2>
          <PayoutForm teachers={teachers} month={month} />
        </section>
      ) : <p className="muted">Lecture seule. Les versements sont enregistrés par l'administrateur.</p>}
    </>
  );
}
