import Link from "next/link";
import { Archive, CalendarCheck, FileDown, UserPlus } from "lucide-react";
import { requireRoles } from "@/lib/auth";
import { getLevels, getLevelsMonthMoney } from "@/lib/data";
import { pageMonth } from "@/lib/billing-months";
import { formatMonth, monthInputValue } from "@/lib/dates";
import { formatDh, levelLabel } from "@/lib/format";
import { LevelBadge } from "@/components/ui";
import { GlobalStudentSearch } from "@/components/global-student-search";
import { CountUp } from "@/components/count-up";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ supprime?: string; mois?: string }>;
}) {
  const [{ supabase, profile }, locale, query] = await Promise.all([
    requireRoles(["admin", "secretary"]),
    getLocale(),
    searchParams,
  ]);
  const sf = getMessages(locale).studentFile;
  const month = await pageMonth(query.mois);
  const mois = monthInputValue(month);
  const [levels, money, archivedRes] = await Promise.all([
    getLevels(supabase),
    getLevelsMonthMoney(supabase, month),
    supabase.from("students").select("id", { count: "exact", head: true }).eq("status", "archived"),
  ]);
  const archivedCount = archivedRes.count ?? 0;
  const totals = [...money.values()].reduce(
    (sum, item) => ({
      students: sum.students + item.students,
      collected: sum.collected + item.collected,
      remaining: sum.remaining + item.remaining,
      unpaid: sum.unpaid + item.unpaidStudents,
    }),
    { students: 0, collected: 0, remaining: 0, unpaid: 0 },
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الكروبات</h1>
          <div className="head-pills">
            <span className="head-pill">
              <strong><CountUp value={totals.students} /></strong> تلميذ
            </span>
            <span className="head-pill head-pill-ok">
              <strong><CountUp value={totals.collected} /> درهم</strong> تخلصو ف {formatMonth(month)}
            </span>
            {totals.remaining > 0 ? (
              <Link href={`/retards?mois=${mois}`} className="head-pill head-pill-warn">
                <strong>{formatDh(totals.remaining)}</strong> ما تخلصوش · {totals.unpaid} تلميذ
              </Link>
            ) : (
              <span className="head-pill head-pill-ok">كلشي خلّص</span>
            )}
          </div>
        </div>
        <div className="page-actions">
          {profile.role === "admin" ? (
            <Link className="btn-ghost" href="/eleves/mois" title="زيد ولا حيد تلامذ من شهر">
              <CalendarCheck size={16} /> راجع شهر
            </Link>
          ) : null}
          <Link className="btn-ghost" href="/eleves/archives">
            <Archive size={16} /> {sf.archivedFilter}
            {archivedCount > 0 ? <span className="btn-count">{archivedCount}</span> : null}
          </Link>
          <Link className="btn-blue" href={`/eleves/nouveau?mois=${mois}`}>
            <UserPlus size={16} /> سجّل تلميذ جديد
          </Link>
        </div>
      </div>
      {query.supprime ? <p className="form-ok">{sf.deleted}</p> : null}

      <GlobalStudentSearch />

      {levels.length === 0 ? (
        <p className="muted">ما كاين حتى كروب.</p>
      ) : (
        <div className="level-grid">
          {levels.map((level) => {
            const stats = money.get(level.id) ?? {
              students: 0,
              collected: 0,
              remaining: 0,
              due: 0,
              paidStudents: 0,
              unpaidStudents: 0,
            };
            const billed = stats.paidStudents + stats.unpaidStudents;
            const progress = stats.due > 0 ? Math.min(100, Math.round((stats.collected / stats.due) * 100)) : 0;
            return (
              <article key={level.id} className="level-card" style={{ ["--level" as string]: level.color }}>
                <Link href={`/eleves/niveaux/${level.id}?mois=${mois}`} className="level-card-link" aria-label={`حل ${levelLabel(level.code)}`}>
                  <div className="level-card-top">
                    <LevelBadge code={level.code} color={level.color} />
                    <div className="level-card-title">
                      <strong>{levelLabel(level.code)}</strong>
                    </div>
                  </div>

                  <div className="level-card-stats">
                    <div>
                      <span className="level-stat-value">{stats.students}</span>
                      <span className="level-stat-label">تلميذ</span>
                    </div>
                    <div>
                      <span className="level-stat-value">{formatDh(stats.collected)}</span>
                      <span className="level-stat-label">تخلّص</span>
                    </div>
                    <div>
                      <span className={stats.remaining > 0 ? "level-stat-value is-warn" : "level-stat-value is-ok"}>
                        {stats.remaining > 0 ? formatDh(stats.remaining) : formatDh(0)}
                      </span>
                      <span className="level-stat-label">ما تخلّصش</span>
                    </div>
                  </div>

                  <div className="level-progress" role="img" aria-label={`${progress}٪ تخلصو`}>
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <div className="level-card-foot">
                    <span className="muted">
                      {billed > 0 ? `${stats.paidStudents} من ${billed} خلصو` : "ما كاين والو هاد الشهر"}
                    </span>
                    {stats.unpaidStudents > 0 ? (
                      <span className="pill pill-overdue">
                        {stats.unpaidStudents} ما خلصوش
                      </span>
                    ) : billed > 0 ? (
                      <span className="pill pill-paid">كلهم خلصو</span>
                    ) : null}
                  </div>
                </Link>
                <a
                  className="level-card-pdf"
                  href={`/api/reports/groupe?niveau=${level.id}&mois=${mois}`}
                  title="هبّط اللائحة PDF"
                  aria-label={`PDF ${levelLabel(level.code)}`}
                >
                  <FileDown size={16} /> PDF
                </a>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
