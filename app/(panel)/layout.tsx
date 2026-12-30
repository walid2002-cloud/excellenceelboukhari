import "@/app/pay.css";
import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { getWorkingMonth, monthChoices, nextToStart } from "@/lib/billing-months";
import { getMonthReview } from "@/lib/data";
import { createAdminClient } from "@/lib/supabase/admin";
import { MonthBar } from "@/components/month-bar";
import { WorkingMonthProvider } from "@/components/working-month";
import { getLocale } from "@/lib/i18n/server";
import { isStaff } from "@/lib/roles";
import { Shell } from "@/components/shell";

let lastEnsureAt = 0;
const ENSURE_INTERVAL_MS = 30 * 60 * 1000;

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const [{ supabase, profile }, locale] = await Promise.all([requireUser(), getLocale()]);
  const working = await getWorkingMonth();
  const admin = profile.role === "admin";
  const review = admin ? (await getMonthReview(createAdminClient()).catch(() => [])).length : 0;
  if (isStaff(profile.role) && Date.now() - lastEnsureAt > ENSURE_INTERVAL_MS) {
    lastEnsureAt = Date.now();
    after(() => {
      void supabase.rpc("ensure_installments", { p_through: working });
    });
  }
  return (
    <WorkingMonthProvider month={working}>
      <Shell profile={profile} locale={locale}>
        <div className="page">
          {profile.role === "absences" ? null : <MonthBar working={working} next={nextToStart(working)} months={monthChoices(working)} admin={admin} review={review} />}
          {children}
        </div>
      </Shell>
    </WorkingMonthProvider>
  );
}
