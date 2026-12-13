import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { ArrowLeft, FileDown, Wallet } from "lucide-react";
import { requireRoles } from "@/lib/auth";
import { getLevels, getTeacherReport, listGroups } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh, levelLabel } from "@/lib/format";
import { MonthToolbar } from "@/components/toolbar";
import { CountUp } from "@/components/count-up";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export default async function TeachersByLevelPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mois?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { supabase } = await requireRoles(["admin"]);
  const month = parseMonth(query.mois);
  const mois = monthInputValue(month);
  const [levels, groups, report] = await Promise.all([getLevels(supabase), listGroups(supabase), getTeacherReport(supabase, month)]);
  const level = levels.find((item) => item.id === id);
  if (!level) notFound();

  const rows = groups
    .filter((group) => group.active && group.level.id === level.id && group.teacher)
    .map((group) => {
      const teacher = group.teacher!;
      const lines = report.lines.filter(
        (line) => line.teacherId === teacher.id && line.levelCode === level.code && line.subjectCode === group.subject.code,
      );
      return {
        group,
        teacher,
        students: new Set(lines.map((line) => line.studentId)).size,
        toPay: lines.reduce((sum, line) => sum + line.payable, 0),
      };
    })
    .sort((a, b) => b.toPay - a.toPay || b.students - a.students || a.group.subject.name.localeCompare(b.group.subject.name, "fr"));

  const totalPay = rows.reduce((sum, row) => sum + row.toPay, 0);
  const maxPay = Math.max(1, ...rows.map((row) => row.toPay));
  const teachers = new Set(rows.map((row) => row.teacher.id)).size;
  const darkText = level.code === "3AC" || level.code === "TCS";

  return (
    <div className="tl-page" style={{ "--lvl": level.color } as CSSProperties}>
      <Link href="/enseignants" className="tl-back"><ArrowLeft size={15} aria-hidden="true" className="flip-rtl" /> Tous les niveaux</Link>

      <section className="tl-hero">
        <div className="tl-hero-text">
          <span className="tl-code" style={{ color: darkText ? "#1b1764" : "#fff" }}>{level.code}</span>
          <h1>{levelLabel(level.code)}</h1>
          <p>{level.name} · {formatMonth(month)}</p>
        </div>
        <div className="tl-stats">
          <div><strong><CountUp value={teachers} /></strong><span>professeur{teachers > 1 ? "s" : ""}</span></div>
          <div><strong><CountUp value={rows.length} /></strong><span>matière{rows.length > 1 ? "s" : ""}</span></div>
          <div className="tl-stat-money"><strong>{formatDh(totalPay)}</strong><span>à payer ce mois</span></div>
        </div>
      </section>

      <MonthToolbar month={month} />

      {rows.length === 0 ? (
        <p className="muted">Aucun professeur pour ce niveau.</p>
      ) : (
        <div className="tl-grid">
          {rows.map((row, index) => {
            const share = totalPay > 0 ? Math.round((row.toPay / totalPay) * 100) : 0;
            const empty = row.students === 0;
            return (
              <article key={row.group.id} className={empty ? "tl-card is-empty" : "tl-card"} style={{ animationDelay: `${Math.min(index, 8) * 0.06}s` }}>
                <header className="tl-card-head">
                  <span className="tl-avatar" aria-hidden="true">{initials(row.teacher.full_name)}</span>
                  <div className="tl-who">
                    <strong>{row.teacher.full_name}</strong>
                    <span className="tl-subject">{row.group.subject.name}</span>
                  </div>
                  {!empty ? <span className="tl-share">{share} %</span> : null}
                </header>

                {empty ? (
                  <p className="tl-empty">Aucun élève ce mois-ci</p>
                ) : (
                  <>
                    <div className="tl-figures">
                      <div><strong>{row.students}</strong><span>élève{row.students > 1 ? "s" : ""}</span></div>
                      <div className="tl-pay"><strong>{formatDh(row.toPay)}</strong><span>à payer</span></div>
                    </div>
                    <div className="tl-bar" aria-hidden="true"><span style={{ width: `${Math.max(4, (row.toPay / maxPay) * 100)}%` }} /></div>
                    {row.toPay === 0 ? (
                      <Link href="/parametres" className="tl-warn">0 DH : la part de cette matière n&apos;est pas renseignée → Paramètres</Link>
                    ) : null}
                  </>
                )}

                <footer className="tl-actions">
                  <Link className="btn-blue" href={`/professeurs/${row.teacher.id}?mois=${mois}`}><Wallet size={15} aria-hidden="true" /> Payer</Link>
                  <a className="btn-ghost" href={`/api/reports/professeur?id=${row.teacher.id}&groupe=${row.group.id}&mois=${mois}`}><FileDown size={15} aria-hidden="true" /> PDF</a>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
