import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getLevels, listStudents } from "@/lib/data";
import { formatDh } from "@/lib/format";
import { Avatar, LevelBadge } from "@/components/ui";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; niveau?: string; statut?: string }>;
}) {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const filters = await searchParams;
  const [students, levels] = await Promise.all([
    listStudents(supabase, { q: filters.q, level: filters.niveau, status: filters.statut }),
    getLevels(supabase),
  ]);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Élèves</p>
          <h1>{students.length} fiche{students.length > 1 ? "s" : ""}</h1>
        </div>
        <Link className="btn-blue" href="/eleves/nouveau">Inscrire un élève</Link>
      </div>
      <form className="filters" method="get">
        <label className="field">Niveau
          <select name="niveau" defaultValue={filters.niveau ?? ""}>
            <option value="">Tous</option>
            {levels.map((level) => <option key={level.id} value={level.id}>{level.code}</option>)}
          </select>
        </label>
        <label className="field">Recherche<input name="q" defaultValue={filters.q ?? ""} placeholder="Nom ou téléphone" /></label>
        <label className="field">Statut
          <select name="statut" defaultValue={filters.statut ?? "active"}>
            <option value="active">Actifs</option>
            <option value="archived">Archivés</option>
          </select>
        </label>
        <button className="btn-blue" type="submit">Filtrer</button>
      </form>
      <div className="list">
        {students.map((student) => (
          <Link key={student.id} href={`/eleves/${student.id}`} className="person">
            <Avatar id={student.id} first={student.firstName} last={student.lastName} hasPhoto={student.hasPhoto} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p><strong>{student.lastName} {student.firstName}</strong></p>
              <p className="muted">{student.formula}</p>
            </div>
            <div style={{ textAlign: "right" }}>
              <LevelBadge code={student.level.code} color={student.level.color} />
              <p className="money">{formatDh(student.monthly)}</p>
            </div>
          </Link>
        ))}
        {students.length === 0 ? <p className="muted">Aucun élève pour ce filtre.</p> : null}
      </div>
    </>
  );
}
