import { CheckCircle2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getPaymentBoard } from "@/lib/data";
import { currentMonth } from "@/lib/dates";
import { toPayCard } from "@/lib/pay-cards";
import { isStaff } from "@/lib/roles";
import { GoneHero } from "@/components/pay-hero";
import { PayCards } from "@/components/pay-cards";
import "@/app/pay.css";

/** Élèves en retard de plus de 5 jours : à appeler pour savoir pourquoi ils ne viennent plus. */
export default async function GonePage() {
  const { supabase, profile } = await requireUser();
  const month = currentMonth();
  const board = await getPaymentBoard(supabase, month, profile.role);
  const staff = isStaff(profile.role);
  return (
    <div className="pb">
      <div className="pb-head">
        <h1>اللي ما بقاوش معانا</h1>
        {board.gone.length > 0 ? <a className="btn-ghost" href="/api/reports/retards?liste=gone">هبّط PDF</a> : null}
      </div>
      {board.gone.length > 0 ? <GoneHero count={board.gone.length} lateDays={board.callAfterDays} total={board.gone.reduce((sum, row) => sum + row.remaining, 0)} /> : null}
      <PayCards cards={board.gone.map((row) => toPayCard(row, "follow"))} mode="gone" month={month} staff={staff} admin={profile.role === "admin"} empty={(
        <section className="empty-hero">
          <span className="empty-hero-icon" aria-hidden="true"><CheckCircle2 size={44} /></span>
          <h2>كاع التلامذ باقين معانا</h2>
        </section>
      )} />
    </div>
  );
}
