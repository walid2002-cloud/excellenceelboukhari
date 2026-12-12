import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { listStudents } from "@/lib/data";
import { levelLabel } from "@/lib/format";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { LevelBadge } from "@/components/ui";

function initials(firstName: string, lastName: string) {
  return `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase() || "EL";
}

/** Élèves archivés : retirés des listes actives, historique (paiements, reçus) conservé. */
export default async function ArchivedStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ supabase }, locale, { q }] = await Promise.all([
    requireRoles(["admin", "secretary"]),
    getLocale(),
    searchParams,
  ]);
  const sf = getMessages(locale).studentFile;
  const students = await listStudents(supabase, { status: "archived", q });

  return (
    <>
      <div className="page-head">
        <div>
          <Link className="back-link" href="/eleves">← {locale === "ar" ? "الأفواج" : "Groupes"}</Link>
          <h1>{sf.archivedTitle}</h1>
          <p className="lead" style={{ fontSize: 16 }}>
            <strong style={{ color: "#524efd" }}>{students.length}</strong>
          </p>
        </div>
        <form className="row" action="/eleves/archives">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder={locale === "ar" ? "بحث…" : "Rechercher…"}
            aria-label={locale === "ar" ? "بحث" : "Rechercher"}
            style={{ maxWidth: 240 }}
          />
        </form>
      </div>

      {students.length === 0 ? (
        <p className="muted">{sf.archivedEmpty}</p>
      ) : (
        <div className="student-rows">
          {students.map((student) => (
            <div key={student.id} className="student-row-card">
              <Link href={`/eleves/${student.id}`} className="student-row-main">
                <span className="avatar avatar-sm" aria-hidden="true">
                  {student.hasPhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/photos/${student.id}?size=thumb&v=${encodeURIComponent(student.photoPath ?? "1")}`}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span>{initials(student.firstName, student.lastName)}</span>
                  )}
                </span>
                <div className="student-row-info">
                  <div className="student-row-name">
                    <strong>{student.lastName} {student.firstName}</strong>
                    {student.parentPhone ? <span className="student-row-phone">{student.parentPhone}</span> : null}
                  </div>
                  <p className="muted student-row-sub">{levelLabel(student.level.code, locale)}</p>
                </div>
              </Link>
              <div className="student-row-actions">
                <LevelBadge code={student.level.code} color={student.level.color} />
                <span className="sa-archived-badge">{sf.archivedBadge}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
