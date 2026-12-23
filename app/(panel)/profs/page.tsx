import Link from "next/link";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { requireRoles } from "@/lib/auth";
import { getTeacherFollowUp, type TeacherFollowUp } from "@/lib/data";
import { formatMonth, parseMonth } from "@/lib/dates";
import { levelLabel } from "@/lib/format";
import { whatsappLink } from "@/lib/whatsapp";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { MonthToolbar } from "@/components/toolbar";
import { TeacherTabs } from "@/components/teacher-tabs";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";

const RING = 2 * Math.PI * 36;

function TeacherCard({ teacher, month }: { teacher: TeacherFollowUp; month: string }) {
  const unpaidCount = teacher.students - teacher.paid;
  // Arrondi vers le bas : 100 % seulement quand tout le monde a payé.
  const progress = teacher.students > 0 ? Math.floor((teacher.paid / teacher.students) * 100) : 0;
  return (
    <InView className="card tf-card">
      <header className="tf-head">
        <div className="tf-head-text">
          <h3>{teacher.name.trim()}</h3>
          <div className="tf-tags">
            {teacher.levels.map((level) => <span key={level.code} className="tf-tag">{levelLabel(level.code)}</span>)}
          </div>
        </div>
        <div className={progress === 100 ? "tf-ring is-full" : "tf-ring"} role="img" aria-label={`${progress} % des élèves ont payé`}>
          <svg viewBox="0 0 82 82" aria-hidden="true">
            <circle className="tf-ring-bg" cx="41" cy="41" r="36" />
            {progress > 0 ? (
              <circle className="tf-ring-on" cx="41" cy="41" r="36" strokeDasharray={`${(progress / 100) * RING} ${RING}`} />
            ) : null}
          </svg>
          <strong aria-hidden="true">{progress}%</strong>
        </div>
      </header>

      <dl className="tf-nums">
        <div><dt>Élèves</dt><dd>{teacher.students}</dd></div>
        <div className="tf-good"><dt>Payés</dt><dd>{teacher.paid}</dd></div>
        <div className={unpaidCount > 0 ? "tf-bad" : undefined}><dt>Non payés</dt><dd>{unpaidCount}</dd></div>
      </dl>

      {teacher.levels.length > 1 ? (
        <ul className="tf-levels">
          {teacher.levels.map((level) => (
            <li key={level.code}><span>{levelLabel(level.code)}</span><strong>{level.paid} payés sur {level.students}</strong></li>
          ))}
        </ul>
      ) : null}

      {unpaidCount === 0 ? (
        <p className="tf-done"><CheckCircle2 size={20} aria-hidden="true" /> Tout le monde a payé</p>
      ) : (
        <details className="tf-unpaid">
          <summary>
            {unpaidCount > 1 ? `Voir les ${unpaidCount} non payés` : "Voir le non payé"}
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <ul>
            {teacher.unpaid.map((student) => {
              const message = `Salam, Excellence Elboukhari. Rappel : le paiement de ${formatMonth(month)} pour ${student.name} (${student.level}) est en attente. Merci de passer au centre. Chokran.`;
              const href = whatsappLink(student.parentPhone, message);
              return (
                <li key={student.studentId}>
                  <span>
                    <Link href={`/eleves/${student.studentId}`}>{student.name}</Link>
                    <small>{levelLabel(student.level)} · {student.subjects.join(", ")}</small>
                  </span>
                  {href ? (
                    <a className="btn-blue" href={href} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                  ) : (
                    <small>Pas de numéro parent</small>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </InView>
  );
}

export default async function TeacherFollowUpPage({
  searchParams,
}: {
  searchParams: Promise<{ mois?: string }>;
}) {
  const [{ supabase, profile }, locale] = await Promise.all([requireRoles(["admin", "secretary"]), getLocale()]);
  const month = parseMonth((await searchParams).mois);
  const teachers = await getTeacherFollowUp(supabase, month);

  // Un élève inscrit chez plusieurs profs n'est compté qu'une fois.
  const total = new Set(teachers.flatMap((teacher) => teacher.studentIds)).size;
  const unpaid = new Set(teachers.flatMap((teacher) => teacher.unpaid.map((student) => student.studentId))).size;

  const missing = (teacher: TeacherFollowUp) => teacher.students - teacher.paid;
  const late = teachers.filter((teacher) => missing(teacher) > 0).sort((a, b) => missing(b) - missing(a) || a.name.localeCompare(b.name, "fr"));
  const done = teachers.filter((teacher) => teacher.students > 0 && missing(teacher) === 0).sort((a, b) => b.students - a.students || a.name.localeCompare(b.name, "fr"));

  const empty = teachers.filter((teacher) => teacher.students === 0);

  return (
    <>
      <TeacherTabs role={profile.role} active="follow" m={getMessages(locale)} />
      <div className="page-head">
        <div>
          <h1>Suivi des profs</h1>
          <p className="lead">Qui a payé chez chaque prof · {formatMonth(month)}</p>
        </div>
        <MonthToolbar month={month} compact />
      </div>

      {teachers.length === 0 ? (
        <p className="muted">Aucun professeur n&apos;a de classe active.</p>
      ) : (
        <section className="kpi-grid tf-kpis" aria-label="Total du centre">
          <article className="kpi-card kpi-highlight">
            <div className="kpi-net-text">
              <p className="kpi-label">Élèves</p>
              <p className="kpi-value"><CountUp value={total} /></p>
              <p className="kpi-foot">Inscrits chez un prof, comptés une fois</p>
            </div>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">Payés</p>
            <p className="kpi-value kpi-up"><CountUp value={total - unpaid} /></p>
            <p className="kpi-foot">Mois réglé en entier</p>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">Non payés</p>
            <p className="kpi-value kpi-down"><CountUp value={unpaid} /></p>
            <p className="kpi-foot">Reste à payer</p>
          </article>
        </section>
      )}

      {late.length > 0 ? (
        <section aria-labelledby="tf-late">
          <h2 id="tf-late" className="tf-title">À relancer</h2>
          <div className="tf-grid">{late.map((teacher) => <TeacherCard key={teacher.teacherId} teacher={teacher} month={month} />)}</div>
        </section>
      ) : null}
      {done.length > 0 ? (
        <section aria-labelledby="tf-done">
          <h2 id="tf-done" className="tf-title">Tout est payé</h2>
          <div className="tf-grid">{done.map((teacher) => <TeacherCard key={teacher.teacherId} teacher={teacher} month={month} />)}</div>
        </section>
      ) : null}
      {empty.length > 0 ? (
        <p className="muted"><strong>Sans élèves :</strong> {empty.map((teacher) => teacher.name.trim()).join(" · ")}</p>
      ) : null}
    </>
  );
}
