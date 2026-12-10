import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRoles } from "@/lib/auth";
import { getGroupRoster } from "@/lib/data";
import { formatTime, parseMonth, weekdayLabel } from "@/lib/dates";
import { fullName } from "@/lib/format";
import { Avatar, LevelBadge } from "@/components/ui";

export default async function GroupPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const month = parseMonth(undefined);
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const roster = await getGroupRoster(supabase, id, month);
  if (!roster) notFound();
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker"><Link href="/eleves">← Groupes</Link></p>
          <h1>{roster.group.subject.name}</h1>
          <p className="lead">
            {roster.group.level.code} · {roster.group.teacher?.full_name ?? "Sans professeur"} · {weekdayLabel(roster.group.weekday)} {formatTime(roster.group.start)}
          </p>
        </div>
        <div className="row">
          <LevelBadge code={roster.group.level.code} color={roster.group.level.color} />
          <span className="salary-total">{roster.rows.length} élève{roster.rows.length > 1 ? "s" : ""}</span>
        </div>
      </div>
      {roster.rows.length === 0 ? <p className="muted">Aucun élève dans cette classe.</p> : (
        <div className="list">
          {roster.rows.map((row) => (
            <Link key={row.studentId} href={`/eleves/${row.studentId}`} className="person">
              <Avatar first={row.firstName} last={row.lastName} id={row.studentId} hasPhoto={row.hasPhoto} />
              <div style={{ flex: 1 }}>
                <p><strong>{fullName(row.firstName, row.lastName)}</strong></p>
                <p className="muted">{row.parentPhone ?? "Sans téléphone"}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
