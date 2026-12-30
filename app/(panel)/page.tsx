import { getWorkingMonth, pageMonth } from "@/lib/billing-months";
import { requireUser } from "@/lib/auth";
import { getDashboard, getDoubleStudents, getEnteredToday, getLevels, getLevelsMonthMoney, getMoneyTrend, getMonthKpis } from "@/lib/data";
import { canSeeCharges, canSeePayroll, isStaff } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { EnteredToday } from "@/components/entered-today";
import { DoubleAlert } from "@/components/double-alert";
import { DashboardOverview } from "@/components/dashboard-overview";
import "../chouf/chouf.css";
import "../wow.css";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const month = (await pageMonth((await searchParams).mois));
  const showKpis = canSeePayroll(profile.role) && canSeeCharges(profile.role);
  const showLevels = profile.role !== "absences";
  const [data, kpis, levels, levelMoney, trend, doubles, entered] = await Promise.all([
    getDashboard(supabase, month, profile.role),
    showKpis ? getMonthKpis(supabase, month, profile.role) : Promise.resolve(null),
    showLevels ? getLevels(supabase).catch(() => []) : Promise.resolve([]),
    showLevels ? getLevelsMonthMoney(supabase, month).catch(() => null) : Promise.resolve(null),
    showLevels ? getMoneyTrend(supabase, month).catch(() => null) : Promise.resolve(null),
    profile.role === "admin" ? getDoubleStudents(supabase, month).catch(() => []) : [],
    profile.role === "admin" ? getEnteredToday(createAdminClient()).catch(() => null) : null,
  ]);

  return (
    <>
      {profile.role === "admin" ? <DoubleAlert doubles={doubles} /> : null}
      <DashboardOverview
        entered={entered ? <EnteredToday rows={entered} /> : null}
        name={profile.full_name.split(" ")[0]}
        month={month}
        isCurrentMonth={month === await getWorkingMonth()}
        staff={isStaff(profile.role)}
        showOverdue={isStaff(profile.role) || profile.role === "associate"}
        today={data.collectedToday}
        overdue={{ toCall: data.toCallCount, students: data.overdueStudents, amount: data.allOverdue }}
        collected={data.collected}
        activeStudents={data.activeStudents}
        kpis={kpis}
        levels={levelMoney ? levels.map((level) => {
          const money = levelMoney.get(level.id);
          return { id: level.id, code: level.code, students: money?.students ?? 0, collected: money?.collected ?? 0, remaining: money?.remaining ?? 0, paidStudents: money?.paidStudents ?? 0, unpaidStudents: money?.unpaidStudents ?? 0 };
        }) : []}
        trend={trend}
        recent={data.recent.slice(0, 6)}
      />
    </>
  );
}
