import { getWorkingMonth, monthChoices, pageMonth } from "@/lib/billing-months";
import { formatMonth, todayInCasablanca } from "@/lib/dates";
import { monthForNew } from "@/lib/domain/money-month";
import { requireRoles } from "@/lib/auth";
import { getLevels, getSettings, listGroups } from "@/lib/data";
import { plansWithPairs } from "@/lib/combos";
import { StudentForm } from "@/components/student-form";

export default async function NewStudentPage({
  searchParams,
}: {
  searchParams: Promise<{ niveau?: string; date?: string; seul?: string; mois?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const params = await searchParams;
  const [month, working, settings, levels, groups] = await Promise.all([
    pageMonth(params.mois ?? params.date),
    getWorkingMonth(),
    getSettings(supabase),
    getLevels(supabase),
    listGroups(supabase),
  ]);
  const plans = await plansWithPairs(supabase, levels, profile.id);
  // Au centre, l'argent donné à partir du 22 compte sur le mois suivant : c'est proposé d'avance, l'administrateur peut changer.
  const choices = monthChoices(working);
  const proposed = params.mois || params.date ? month : monthForNew(todayInCasablanca(), working);
  return (
    <>
      <h1>سجّل تلميذ جديد</h1>
        <StudentForm levels={levels} plans={plans} groups={groups} allowFree={profile.role === "admin"} defaultLevelId={params.niveau}
          choices={choices} defaultMonth={proposed} dueDay={settings.due_day}
          onlyMonth={params.seul === "1" && params.date && /^\d{4}-\d{2}-01$/.test(params.date) ? params.date : undefined}
          onlyMonthLabel={params.seul === "1" && params.date && /^\d{4}-\d{2}-01$/.test(params.date) ? formatMonth(params.date) : undefined}
        />
    </>
  );
}
