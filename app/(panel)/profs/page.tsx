import { requireRoles } from "@/lib/auth";
import { getTeacherFollowUp } from "@/lib/data";
import { formatMonth, parseMonth } from "@/lib/dates";
import { whatsappLink } from "@/lib/whatsapp";
import { MonthToolbar } from "@/components/toolbar";
import { TeacherTabs } from "@/components/teacher-tabs";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";

export default async function TeacherFollowUpPage({
  searchParams,
}: {
  searchParams: Promise<{ mois?: string }>;
}) {
  const [{ supabase, profile }, locale] = await Promise.all([requireRoles(["admin", "secretary"]), getLocale()]);
  const month = parseMonth((await searchParams).mois);
  const teachers = await getTeacherFollowUp(supabase, month);
  const totals = teachers.reduce(
    (sum, teacher) => ({ students: sum.students + teacher.students, paid: sum.paid + teacher.paid }),
    { students: 0, paid: 0 },
  );

  return (
    <>
      <TeacherTabs role={profile.role} active="follow" m={getMessages(locale)} />
      <div className="page-head">
        <div>
          <h1>Suivi des profs</h1>
          <p className="lead">
            {formatMonth(month)} · {totals.paid} élève{totals.paid > 1 ? "s" : ""} payé{totals.paid > 1 ? "s" : ""} sur{" "}
            {totals.students}
          </p>
        </div>
        <MonthToolbar month={month} compact />
      </div>

      {teachers.length === 0 ? <p className="muted">Aucun professeur n'a de classe active.</p> : null}

      <div className="teacher-follow-list">
        {teachers.map((teacher) => {
          const progress = teacher.students > 0 ? Math.round((teacher.paid / teacher.students) * 100) : 0;
          return (
            <section key={teacher.teacherId} className="card teacher-follow-card">
              <header className="teacher-follow-head">
                <div>
                  <h2>{teacher.name}</h2>
                  <p className="muted">
                    {teacher.groups} classe{teacher.groups > 1 ? "s" : ""} · {teacher.students} élève{teacher.students > 1 ? "s" : ""}
                  </p>
                </div>
                <strong className="teacher-follow-progress">{progress}%</strong>
              </header>

              <div className="teacher-follow-bar" aria-hidden="true">
                <span style={{ width: `${progress}%` }} />
              </div>
              <p className="muted">
                {teacher.paid} payé{teacher.paid > 1 ? "s" : ""} · {teacher.students - teacher.paid} non payé
                {teacher.students - teacher.paid > 1 ? "s" : ""}
              </p>

              {teacher.levels.length > 0 ? (
                <div className="table-wrap">
                  <table className="teacher-follow-table">
                    <thead>
                      <tr>
                        <th>Niveau</th>
                        <th>Élèves</th>
                        <th>Payés</th>
                        <th>Reste</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teacher.levels.map((level) => (
                        <tr key={level.code}>
                          <td>{level.name}</td>
                          <td>{level.students}</td>
                          <td>{level.paid}</td>
                          <td>{level.students - level.paid}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <details className="teacher-unpaid" open={teacher.unpaid.length > 0 && teacher.unpaid.length <= 8}>
                <summary>Non payés ({teacher.unpaid.length})</summary>
                {teacher.unpaid.length === 0 ? (
                  <p className="muted">Tout le monde est à jour pour ce mois.</p>
                ) : (
                  <ul className="teacher-unpaid-list">
                    {teacher.unpaid.map((student) => {
                      const message = `Salam, Excellence Elboukhari. Rappel : le paiement de ${formatMonth(month)} pour ${student.name} (${student.level}) est en attente. Merci de passer au centre. Chokran.`;
                      const href = whatsappLink(student.parentPhone, message);
                      return (
                        <li key={student.studentId}>
                          <span>
                            <strong>{student.name}</strong>
                            <span className="muted"> · {student.level}</span>
                            <span className="muted"> · {student.subjects.join(", ")}</span>
                          </span>
                          {href ? (
                            <a className="btn-blue teacher-unpaid-wa" href={href} target="_blank" rel="noopener noreferrer">
                              Relancer sur WhatsApp
                            </a>
                          ) : (
                            <span className="muted">Pas de numéro parent</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </details>
            </section>
          );
        })}
      </div>
    </>
  );
}
