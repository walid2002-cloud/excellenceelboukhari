import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRoles } from "@/lib/auth";
import { getLevels, listStudents } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { GroupLevelTabs } from "@/components/group-level-tabs";

const GROUP_LABEL: Record<string, string> = {
  "3AC": "3ème collège",
  TCS: "Tronc commun",
  "1BAC": "1er bac",
  "2BAC": "2ème bac",
};

export default async function LevelGroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mois?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const month = parseMonth(query.mois);
  const mois = monthInputValue(month);

  // Only load level info + student list on initial render; detailed stats lazy-load on tab click!
  const [levels, students] = await Promise.all([
    getLevels(supabase),
    listStudents(supabase, { level: id, month }),
  ]);
  const level = levels.find((item) => item.id === id);
  if (!level) notFound();

  const canEdit = profile.role === "admin" || profile.role === "secretary";
  const canSeeMoney = profile.role === "admin" || profile.role === "secretary";

  return (
    <>
      <div className="page-head">
        <div>
          <Link className="back-link" href="/eleves">← Tous les groupes</Link>
          <h1>{GROUP_LABEL[level.code] ?? level.name}</h1>
          <p className="lead">{level.name} · {formatMonth(month)}</p>
        </div>
        <div className="page-actions">
          <span className="level-tag" style={{ background: level.color }}>{level.code}</span>
          {canEdit ? (
            <Link className="btn-blue" href={`/eleves/nouveau?niveau=${level.id}`}>Inscrire</Link>
          ) : null}
          <a className="btn-ghost" href={`/api/reports/groupe?niveau=${level.id}&mois=${mois}`}>PDF</a>
        </div>
      </div>

      <GroupLevelTabs
        levelId={level.id}
        month={month}
        students={students.map((student) => ({
          id: student.id,
          firstName: student.firstName,
          lastName: student.lastName,
          parentPhone: student.parentPhone,
          hasPhoto: student.hasPhoto,
          photoPath: student.photoPath,
          formula: student.formula,
          monthly: student.monthly,
          paid: student.paid,
          paymentStatus: student.paymentStatus,
        }))}
        canEdit={canEdit}
        canSeeMoney={canSeeMoney}
      />
    </>
  );
}
