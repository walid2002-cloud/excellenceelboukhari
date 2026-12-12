import Link from "next/link";
import { Archive, UserPlus } from "lucide-react";
import { requireRoles } from "@/lib/auth";
import { getLevels, getLevelsMonthMoney } from "@/lib/data";
import { currentMonth, formatMonth, monthInputValue } from "@/lib/dates";
import { formatDh, levelLabel } from "@/lib/format";
import { LevelBadge } from "@/components/ui";
import { GlobalStudentSearch } from "@/components/global-student-search";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ supprime?: string }>;
}) {
  const [{ supabase }, locale, query] = await Promise.all([
    requireRoles(["admin", "secretary"]),
    getLocale(),
    searchParams,
  ]);
  const sf = getMessages(locale).studentFile;
  const mois = monthInputValue(currentMonth());
  const month = currentMonth();
  const [levels, money] = await Promise.all([
    getLevels(supabase),
    getLevelsMonthMoney(supabase, month),
  ]);
  const totalStudents = [...money.values()].reduce((sum, item) => sum + item.students, 0);
  const totalCollected = [...money.values()].reduce((sum, item) => sum + item.collected, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Groupes</h1>
          <p className="lead" style={{ fontSize: 16 }}>
            <strong className="text-brand">{totalStudents}</strong> élèves
            {" · "}
            encaissé {formatMonth(month)} :{" "}
            <strong className="text-brand">{formatDh(totalCollected)}</strong>
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn-ghost" href="/eleves/archives">
            <Archive size={16} /> {sf.archivedFilter}
          </Link>
          <Link className="btn-blue" href="/eleves/nouveau">
            <UserPlus size={16} /> Inscrire un élève
          </Link>
        </div>
      </div>
      {query.supprime ? <p className="form-ok">{sf.deleted}</p> : null}

      <GlobalStudentSearch />

      {levels.length === 0 ? (
        <p className="muted">Aucun groupe pour l’instant.</p>
      ) : (
        <div className="class-list">
          {levels.map((level) => {
            const stats = money.get(level.id) ?? { students: 0, collected: 0, remaining: 0, due: 0 };
            return (
              <div key={level.id} className="class-row">
                <Link
                  href={`/eleves/niveaux/${level.id}`}
                  className="class-row-main"
                  style={{ flex: 1, textDecoration: "none", color: "inherit" }}
                >
                  <LevelBadge code={level.code} color={level.color} />
                  <div>
                    <strong>{levelLabel(level.code)}</strong>
                    <p className="muted">{level.name}</p>
                  </div>
                </Link>
                <div className="class-row-count">
                  <span className="stat-value" style={{ fontSize: 22 }}>{stats.students}</span>
                  <span className="muted">élèves</span>
                  <strong className="text-ink" style={{ marginTop: 8, fontSize: 15 }}>
                    {formatDh(stats.collected)}
                  </strong>
                  <span className="muted">encaissé</span>
                  {stats.remaining > 0 ? (
                    <span className="muted" style={{ marginTop: 4 }}>Reste {formatDh(stats.remaining)}</span>
                  ) : null}
                  <div className="row" style={{ marginTop: 10, gap: 8 }}>
                    <Link className="btn-blue" href={`/eleves/niveaux/${level.id}`}>Ouvrir</Link>
                    <a className="btn-quiet" href={`/api/reports/groupe?niveau=${level.id}&mois=${mois}`}>PDF</a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
