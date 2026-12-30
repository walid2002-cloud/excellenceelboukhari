import { CheckCircle2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getPaymentBoard, getSettings } from "@/lib/data";
import { getWorkingMonth, monthChoices, pageMonth } from "@/lib/billing-months";
import { monthInputValue } from "@/lib/dates";
import { toPayCard } from "@/lib/pay-cards";
import { isStaff } from "@/lib/roles";
import { GoneHero } from "@/components/pay-hero";
import { PayCards } from "@/components/pay-cards";

/** Élèves en retard de plus de 5 jours : à appeler pour savoir pourquoi ils ne viennent plus. */
export default async function GonePage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const [month, working] = await Promise.all([searchParams.then((params) => pageMonth(params.mois)), getWorkingMonth()]);
  const [board, settings] = await Promise.all([getPaymentBoard(supabase, month, profile.role), getSettings(supabase)]);
  const staff = isStaff(profile.role);
  return (
    <div className="pb">
      <div className="pb-head">
        <h1>اللي ما بقاوش معانا</h1>
        {board.gone.length > 0 ? <a className="btn-ghost" href={`/api/reports/retards?liste=gone&mois=${monthInputValue(month)}`}>هبّط PDF</a> : null}
      </div>
      {board.gone.length > 0 ? <GoneHero count={board.gone.length} lateDays={board.callAfterDays} total={board.gone.reduce((sum, row) => sum + row.remaining, 0)} /> : null}
      <PayCards cards={board.gone.map((row) => toPayCard(row, "follow", month))} mode="gone" month={month} choices={monthChoices(working)} dueDay={settings.due_day} staff={staff} admin={profile.role === "admin"} empty={(
        <section className="empty-hero">
          <span className="empty-hero-icon" aria-hidden="true"><CheckCircle2 size={44} /></span>
          <h2>كاع التلامذ باقين معانا</h2>
        </section>
      )} />
    </div>
  );
}
