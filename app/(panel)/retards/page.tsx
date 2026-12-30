import { CheckCircle2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getPaymentBoard, getSettings } from "@/lib/data";
import { monthChoices, pageMonth, getWorkingMonth } from "@/lib/billing-months";
import { formatMonth, monthInputValue } from "@/lib/dates";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { toPayCard } from "@/lib/pay-cards";
import { isStaff } from "@/lib/roles";
import { LateHero } from "@/components/pay-hero";
import { PayCards } from "@/components/pay-cards";

/** Élèves en retard de 1 à 5 jours, et fiches en double. */
export default async function OverduePage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const [month, working] = await Promise.all([searchParams.then((params) => pageMonth(params.mois)), getWorkingMonth()]);
  const [board, settings] = await Promise.all([getPaymentBoard(supabase, month, profile.role), getSettings(supabase)]);
  const pay = { month, choices: monthChoices(working), dueDay: settings.due_day, admin: profile.role === "admin" };
  const staff = isStaff(profile.role);
  return (
    <div className="pb">
      <div className="pb-head">
        <div>
          <h1>اللي ما خلصوش</h1>
          <p>{formatMonth(month)} · {studentsInDarija(board.late.length + board.waiting.length)} باقي ما خلصو.</p>
        </div>
        {board.late.length > 0 ? <a className="btn-ghost" href={`/api/reports/retards?liste=late&mois=${monthInputValue(month)}`}>هبّط PDF</a> : null}
      </div>
      {board.late.length > 0 ? <LateHero days={board.late.map((row) => row.daysLate)} lateDays={board.callAfterDays} total={board.late.reduce((sum, row) => sum + row.remaining, 0)} /> : null}
      <PayCards cards={board.late.map((row) => toPayCard(row, "follow", month))} mode="late" {...pay} staff={staff} empty={board.waiting.length > 0 ? <></> : (
        <section className="empty-hero">
          <span className="empty-hero-icon" aria-hidden="true"><CheckCircle2 size={44} /></span>
          <h2>ما كاين حتى واحد معطل</h2>
          {board.gone.length > 0 ? <p className="muted">اللي فاتو {board.callAfterDays} أيام راهم فـ «اللي ما بقاوش معانا».</p> : null}
        </section>
      )} />
      {board.waiting.length > 0 ? (
        <>
          <div className="pb-head"><div><h2>كنتسناو الخلاص ديالهم ({board.waiting.length})</h2><p>مازال ما وصل النهار ديالهم. ملي يجي شي واحد، كليكي «خلّصو».</p></div></div>
          <PayCards cards={board.waiting.map((row) => toPayCard(row, "follow", month))} mode="waiting" {...pay} staff={staff} />
        </>
      ) : null}
      {board.doubles.length > 0 ? (
        <>
          <div className="pb-head"><div><h2>مسجلين جوج مرات</h2><p>هادو ما خاصناش نسالوهم: خلصو فالفيش الأخرى ديالهم.</p></div></div>
          <PayCards cards={board.doubles.map((row) => toPayCard(row, "follow", month))} mode="double" {...pay} staff={staff} />
        </>
      ) : null}
    </div>
  );
}
