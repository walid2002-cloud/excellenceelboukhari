import { pageMonth } from "@/lib/billing-months";
import Link from "next/link";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { requireRoles } from "@/lib/auth";
import { getTeacherFollowUp, type TeacherFollowUp } from "@/lib/data";
import { formatMonth } from "@/lib/dates";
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
        <div className={progress === 100 ? "tf-ring is-full" : "tf-ring"} role="img" aria-label={`${progress}٪ من التلامذ خلصو`}>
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
        <div><dt>التلامذ</dt><dd>{teacher.students}</dd></div>
        <div className="tf-good"><dt>خلصو</dt><dd>{teacher.paid}</dd></div>
        <div className={unpaidCount > 0 ? "tf-bad" : undefined}><dt>ما خلصوش</dt><dd>{unpaidCount}</dd></div>
      </dl>

      {teacher.levels.length > 1 ? (
        <ul className="tf-levels">
          {teacher.levels.map((level) => (
            <li key={level.code}><span>{levelLabel(level.code)}</span><strong>{level.paid} خلصو من {level.students}</strong></li>
          ))}
        </ul>
      ) : null}

      {unpaidCount === 0 ? (
        <p className="tf-done"><CheckCircle2 size={20} aria-hidden="true" /> كلشي خلّص</p>
      ) : (
        <details className="tf-unpaid">
          <summary>
            {unpaidCount > 1 ? `شوف ${unpaidCount} اللي ما خلصوش` : "شوف اللي ما خلّصش"}
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <ul>
            {teacher.unpaid.map((student) => {
              const message = `السلام، معاكم Excellence Elboukhari. كنفكروكم بلي خلاص ${formatMonth(month)} ديال ${student.name} (${student.level}) مازال. عافاكم دوزو لـ Centre. شكرا.`;
              const href = whatsappLink(student.parentPhone, message);
              return (
                <li key={student.studentId}>
                  <span>
                    <Link href={`/eleves/${student.studentId}`}>{student.name}</Link>
                    <small>{levelLabel(student.level)} · {student.subjects.join(", ")}</small>
                  </span>
                  {href ? (
                    <a className="btn-blue" href={href} target="_blank" rel="noopener noreferrer">واتساب</a>
                  ) : (
                    <small>ما كايناش نمرة الوالدين</small>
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
  const month = (await pageMonth((await searchParams).mois));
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
          <h1>تتبع الأساتذة</h1>
          <p className="lead">شكون خلّص عند كل أستاذ · {formatMonth(month)}</p>
        </div>
        <MonthToolbar month={month} compact />
      </div>

      {teachers.length === 0 ? (
        <p className="muted">ما كاين حتى أستاذ عندو كروب.</p>
      ) : (
        <section className="kpi-grid tf-kpis" aria-label="مجموع Centre">
          <article className="kpi-card kpi-highlight">
            <div className="kpi-net-text">
              <p className="kpi-label">التلامذ</p>
              <p className="kpi-value"><CountUp value={total} /></p>
              <p className="kpi-foot">كل تلميذ محسوب مرة وحدة</p>
            </div>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">خلصو</p>
            <p className="kpi-value kpi-up"><CountUp value={total - unpaid} /></p>
            <p className="kpi-foot">خلصو الشهر كامل</p>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">ما خلصوش</p>
            <p className="kpi-value kpi-down"><CountUp value={unpaid} /></p>
            <p className="kpi-foot">باقي ليه</p>
          </article>
        </section>
      )}

      {late.length > 0 ? (
        <section aria-labelledby="tf-late">
          <h2 id="tf-late" className="tf-title">خاصنا نعيطو ليهم</h2>
          <div className="tf-grid">{late.map((teacher) => <TeacherCard key={teacher.teacherId} teacher={teacher} month={month} />)}</div>
        </section>
      ) : null}
      {done.length > 0 ? (
        <section aria-labelledby="tf-done">
          <h2 id="tf-done" className="tf-title">كلشي خلّص</h2>
          <div className="tf-grid">{done.map((teacher) => <TeacherCard key={teacher.teacherId} teacher={teacher} month={month} />)}</div>
        </section>
      ) : null}
      {empty.length > 0 ? (
        <p className="muted"><strong>بلا تلامذ:</strong> {empty.map((teacher) => teacher.name.trim()).join(" · ")}</p>
      ) : null}
    </>
  );
}
