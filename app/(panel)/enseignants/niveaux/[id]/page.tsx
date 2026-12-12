import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRoles } from "@/lib/auth";
import { getLevels, getTeacherReport, listGroups } from "@/lib/data";
import { currentMonth, formatMonth, monthInputValue } from "@/lib/dates";
import { formatDh, levelLabel } from "@/lib/format";
import { LevelBadge } from "@/components/ui";

export default async function TeachersByLevelPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase } = await requireRoles(["admin"]);
  const month = currentMonth();
  const mois = monthInputValue(month);
  const [levels, groups, report] = await Promise.all([
    getLevels(supabase),
    listGroups(supabase),
    getTeacherReport(supabase, month),
  ]);
  const level = levels.find((item) => item.id === id);
  if (!level) notFound();

  const levelGroups = groups
    .filter((group) => group.active && group.level.id === level.id && group.teacher)
    .sort((a, b) => a.subject.name.localeCompare(b.subject.name, "fr"));

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker"><Link href="/enseignants">← Tous les niveaux</Link></p>
          <h1>{levelLabel(level.code)}</h1>
          <p className="lead">
            {level.name} · {formatMonth(month)} · un professeur = une matière
          </p>
        </div>
        <LevelBadge code={level.code} color={level.color} />
      </div>

      {levelGroups.length === 0 ? (
        <p className="muted">Aucun professeur pour ce niveau.</p>
      ) : (
        <div className="list">
          {levelGroups.map((group) => {
            const teacher = group.teacher!;
            const lines = report.lines.filter(
              (line) =>
                line.teacherId === teacher.id &&
                line.levelCode === level.code &&
                line.subjectCode === group.subject.code,
            );
            const students = new Set(lines.map((line) => line.studentId)).size;
            const toPay = lines.reduce((sum, line) => sum + line.payable, 0);
            return (
              <div key={group.id} className="person" style={{ alignItems: "center" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p><strong style={{ fontSize: 17 }}>{teacher.full_name}</strong></p>
                  <p className="muted">{group.subject.name}</p>
                  <p style={{ marginTop: 8 }}>
                    <strong className="text-brand" style={{ fontSize: 18 }}>{students}</strong>
                    <span className="muted"> élève{students > 1 ? "s" : ""}</span>
                    <span className="muted"> · </span>
                    <strong className="text-ink" style={{ fontSize: 18 }}>{formatDh(toPay)}</strong>
                    <span className="muted"> à payer</span>
                  </p>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <a
                    className="btn-blue"
                    href={`/api/reports/professeur?id=${teacher.id}&groupe=${group.id}&mois=${mois}`}
                  >
                    PDF
                  </a>
                  <Link className="btn-quiet" href={`/professeurs/${teacher.id}?mois=${mois}`}>
                    Payer
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
