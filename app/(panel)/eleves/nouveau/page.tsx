import { formatMonth } from "@/lib/dates";
import { requireRoles } from "@/lib/auth";
import { getLevels, getPlans, listGroups } from "@/lib/data";
import { StudentForm } from "@/components/student-form";

export default async function NewStudentPage({
  searchParams,
}: {
  searchParams: Promise<{ niveau?: string; date?: string; seul?: string }>;
}) {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const params = await searchParams;
  const [levels, plans, groups] = await Promise.all([
    getLevels(supabase),
    getPlans(supabase),
    listGroups(supabase),
  ]);
  return (
    <>
      <p className="kicker">Inscription</p>
      <h1>Inscrire un élève</h1>
      <p className="lead">La photo peut être prise depuis le téléphone. Le prix est figé au moment de l&apos;inscription.</p>
      <div className="card" style={{ marginTop: 16 }}>
        <StudentForm levels={levels} plans={plans} groups={groups} defaultLevelId={params.niveau}
          defaultEnrolledOn={params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined}
          onlyMonth={params.seul === "1" && params.date && /^\d{4}-\d{2}-01$/.test(params.date) ? params.date : undefined}
          onlyMonthLabel={params.seul === "1" && params.date && /^\d{4}-\d{2}-01$/.test(params.date) ? formatMonth(params.date) : undefined}
        />
      </div>
    </>
  );
}
