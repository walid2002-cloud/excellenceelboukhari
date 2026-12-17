import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { formatDay } from "@/lib/dates";
import { DeletePhotoButton } from "@/components/delete-photo-button";

export const dynamic = "force-dynamic";

type Change = {
  id: string;
  created_at: string;
  action: "student_self_name" | "student_self_photo" | "student_self_phone";
  student_id: string | null;
  first_name: string | null;
  last_name: string | null;
  details: Record<string, string | null> | null;
};

function time(iso: string) {
  return new Intl.DateTimeFormat("fr-MA", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" }).format(new Date(iso));
}

/** Ce que les élèves ont modifié depuis le compte partagé « Espace élèves ». */
export default async function StudentSpaceChangesPage() {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const { data, error } = await supabase.rpc("student_self_changes", { p_limit: 200 });
  const rows = (Array.isArray(data) ? data : []) as Change[];
  // Photo encore en place sur la fiche ? (sinon pas de bouton Supprimer)
  const photoIds = [...new Set(rows.filter((r) => r.action === "student_self_photo" && r.student_id).map((r) => r.student_id as string))];
  const current = new Map<string, string | null>();
  if (photoIds.length) {
    const { data: photos } = await supabase.from("students").select("id, photo_path").in("id", photoIds);
    for (const p of photos ?? []) current.set(p.id as string, (p.photo_path as string | null) ?? null);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Scolarité</p>
          <h1>Espace élèves</h1>
          <p className="lead">Noms corrigés, photos et numéros ajoutés par les élèves eux-mêmes, du plus récent au plus ancien.</p>
        </div>
      </div>

      <section className="card ks-admin-help">
        <p>
          Les élèves se connectent avec le compte partagé <strong>Espace élèves</strong> (créé dans <Link href="/equipe">Équipe</Link>).
          Ils peuvent seulement chercher leur fiche, corriger leur nom et mettre leur photo. Ils ne voient ni paiements, ni téléphones.
        </p>
      </section>

      {error ? (
        <div className="callout"><strong>Liste indisponible</strong><p>Le script SQL « security_and_student_space » doit être exécuté dans Supabase.</p></div>
      ) : rows.length === 0 ? (
        <div className="empty-state"><p>Aucune modification pour l&apos;instant.</p></div>
      ) : (
        <ul className="ks-admin-list">
          {rows.map((row) => {
            const d = row.details ?? {};
            const name = `${row.last_name ?? ""} ${row.first_name ?? ""}`.trim() || "Élève supprimé";
            return (
              <li key={row.id} className="ks-admin-row">
                {row.action === "student_self_photo" && row.student_id ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="ks-admin-photo" src={`/api/photos/${row.student_id}?size=thumb&v=${encodeURIComponent(d.new_path ?? "1")}`} alt="" />
                ) : (
                  <span className="ks-admin-icon" aria-hidden="true">{row.action === "student_self_phone" ? "☎" : "Aa"}</span>
                )}
                <div className="ks-admin-text">
                  {row.student_id ? <Link href={`/eleves/${row.student_id}`}><strong>{name}</strong></Link> : <strong>{name}</strong>}
                  {row.action === "student_self_phone" ? (
                    <span>
                      {d.field === "parent" ? "Numéro du parent" : "Numéro de l'élève"} :{" "}
                      <a href={`tel:${d.new_phone ?? ""}`}><b>{d.new_phone}</b></a>
                      {d.old_phone ? <> (avant : <s>{d.old_phone}</s>)</> : null}
                    </span>
                  ) : row.action === "student_self_name" ? (
                    <span>
                      Nom corrigé : <s>{d.old_last_name} {d.old_first_name}</s> → <b>{d.new_last_name} {d.new_first_name}</b>
                    </span>
                  ) : (
                    <span>
                      {d.old_path ? "Photo remplacée" : "Photo ajoutée"}
                      {row.student_id && current.get(row.student_id) !== d.new_path ? " · plus utilisée" : ""}
                    </span>
                  )}
                </div>
                {profile.role === "admin" && row.action === "student_self_photo" && row.student_id && current.get(row.student_id) === d.new_path ? (
                  <DeletePhotoButton studentId={row.student_id} variant="inline" />
                ) : null}
                <time className="ks-admin-time" dateTime={row.created_at}>
                  {formatDay(row.created_at.slice(0, 10))} · {time(row.created_at)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
