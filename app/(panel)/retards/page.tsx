import { CheckCircle2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getPaymentBoard } from "@/lib/data";
import { currentMonth } from "@/lib/dates";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { toPayCard } from "@/lib/pay-cards";
import { isStaff } from "@/lib/roles";
import { LateHero } from "@/components/pay-hero";
import { PayCards } from "@/components/pay-cards";
import "@/app/pay.css";

/** Élèves en retard de 1 à 5 jours, et fiches en double. */
export default async function OverduePage() {
  const { supabase, profile } = await requireUser();
  const month = currentMonth();
  const board = await getPaymentBoard(supabase, month, profile.role);
  const staff = isStaff(profile.role);
  return (
    <div className="pb">
      <div className="pb-head">
        <div>
          <h1>اللي ما خلصوش</h1>
          <p>هادو مازال ما فاتوش {board.callAfterDays} أيام. غير فكرهم.</p>
        </div>
        {board.late.length > 0 ? <a className="btn-ghost" href="/api/reports/retards?liste=late">هبّط PDF</a> : null}
      </div>
      {board.late.length > 0 ? <LateHero days={board.late.map((row) => row.daysLate)} lateDays={board.callAfterDays} total={board.late.reduce((sum, row) => sum + row.remaining, 0)} /> : null}
      {board.waiting.length > 0 ? <p className="pb-note">{studentsInDarija(board.waiting.length)} مازال ما وصل نهار الخلاص ديالهم.</p> : null}
      <PayCards cards={board.late.map((row) => toPayCard(row, "follow"))} mode="late" month={month} staff={staff} admin={profile.role === "admin"} empty={(
        <section className="empty-hero">
          <span className="empty-hero-icon" aria-hidden="true"><CheckCircle2 size={44} /></span>
          <h2>ما كاين حتى واحد معطل</h2>
          {board.gone.length > 0 ? <p className="muted">اللي فاتو {board.callAfterDays} أيام راهم فـ «اللي ما بقاوش معانا».</p> : null}
        </section>
      )} />
      {board.doubles.length > 0 ? (
        <>
          <div className="pb-head"><div><h2>مسجلين جوج مرات</h2><p>هادو ما خاصناش نسالوهم: خلصو فالفيش الأخرى ديالهم.</p></div></div>
          <PayCards cards={board.doubles.map((row) => toPayCard(row, "follow"))} mode="double" month={month} staff={staff} />
        </>
      ) : null}
    </div>
  );
}
