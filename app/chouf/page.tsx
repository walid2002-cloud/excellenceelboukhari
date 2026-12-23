import type { Metadata } from "next";
import { DarijaOverview } from "@/components/darija-overview";
import { requireViewer } from "@/lib/auth";
import { getSimpleOverview } from "@/lib/data";
import { currentMonth, shiftMonth, todayInCasablanca } from "@/lib/dates";
import { CAISSE_START, shiftDay } from "@/lib/domain/caisse";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "السنتر" };

export default async function ChoufPage({ searchParams }: { searchParams: Promise<{ jour?: string; mois?: string }> }) {
  const [{ profile }, params] = await Promise.all([requireViewer(), searchParams]);
  const today = todayInCasablanca();
  const thisMonth = currentMonth();
  const lastMonth = shiftMonth(thisMonth, -1);
  const hasLastMonth = lastMonth >= CAISSE_START;
  const yesterday = params.jour === "hier";
  const previous = hasLastMonth && params.mois === "passe";
  const day = yesterday ? shiftDay(today, -1) : today;
  const month = previous ? lastMonth : thisMonth;
  // Ce compte n'a aucun droit de lecture dans la base : le serveur lit pour lui et ne donne que les totaux.
  const overview = await getSimpleOverview(createAdminClient(), day, month);
  return (
    <DarijaOverview
      overview={overview}
      day={day}
      month={month}
      yesterday={yesterday}
      previous={previous}
      hasLastMonth={hasLastMonth}
      name={profile.full_name}
      isAdmin={profile.role === "admin"}
    />
  );
}
