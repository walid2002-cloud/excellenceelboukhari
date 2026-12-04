import { notFound } from "next/navigation";
import { requireRoles } from "@/lib/auth";
import { getGroupRoster } from "@/lib/data";
import { formatMonth, formatTime, monthInputValue, parseMonth, weekdayLabel } from "@/lib/dates";
import { formatDh, fullName } from "@/lib/format";
import { LevelBadge, StatusBadge } from "@/components/ui";

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mois?: string }>;
}) {
  const { id } = await params;
  const month = parseMonth((await searchParams).mois);
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const roster = await getGroupRoster(supabase, id, month);
  if (!roster) notFound();
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Groupe</p>
          <h1>{roster.group.name}</h1>
          <p className="lead">{roster.group.subject.name} · {roster.group.teacher?.full_name ?? "Professeur à désigner"} · {weekdayLabel(roster.group.weekday)} {formatTime(roster.group.start)}–{formatTime(roster.group.end)}</p>
        </div>
        <LevelBadge code={roster.group.level.code} color={roster.group.level.color} />
      </div>
      <form className="row" method="get">
        <label className="field">Mois<input type="month" name="mois" defaultValue={monthInputValue(month)} /></label>
        <button className="btn-blue" type="submit">Afficher</button>
        <a className="btn-ghost" href={`/api/reports/groupe?id=${id}&mois=${monthInputValue(month)}`}>Exporter la liste</a>
      </form>
      <div className="table-wrap card">
        <table>
          <thead><tr><th>Élève</th><th>Téléphone</th><th>Formule</th><th>Situation</th><th className="num">Reste</th></tr></thead>
          <tbody>
            {roster.rows.map((row) => (
              <tr key={row.studentId}>
                <td><a href={`/eleves/${row.studentId}`}>{fullName(row.firstName, row.lastName)}</a></td>
                <td>{row.parentPhone ?? "—"}</td>
                <td>{row.formula || "—"}</td>
                <td><StatusBadge status={row.status} /></td>
                <td className="num">{formatDh(row.remaining)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="list cards-only">
        {roster.rows.map((row) => (
          <a key={row.studentId} href={`/eleves/${row.studentId}`} className="person">
            <div style={{ flex: 1 }}>
              <p><strong>{fullName(row.firstName, row.lastName)}</strong></p>
              <p className="muted">{row.parentPhone ?? "Sans téléphone"} · {row.formula}</p>
            </div>
            <StatusBadge status={row.status} />
          </a>
        ))}
      </div>
      <p className="muted">{roster.rows.length} élève{roster.rows.length > 1 ? "s" : ""} · {formatMonth(month)}</p>
    </>
  );
}
