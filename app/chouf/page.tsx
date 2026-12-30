import type { Metadata } from "next";
import { DarijaOverview } from "@/components/darija-overview";
import { requireViewer } from "@/lib/auth";
import { getSimpleOverview, getSlotRosters } from "@/lib/data";
import { getWorkingMonth } from "@/lib/billing-months";
import { todayInCasablanca } from "@/lib/dates";
import { shiftDay } from "@/lib/domain/caisse";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "حساب Centre" };

export default async function ChoufPage({ searchParams }: { searchParams: Promise<{ jour?: string }> }) {
  const [{ profile }, params] = await Promise.all([requireViewer(), searchParams]);
  const today = todayInCasablanca();
  const yesterday = params.jour === "hier";
  const day = yesterday ? shiftDay(today, -1) : today;
  // Ce compte n'a aucun droit de lecture dans la base : le serveur lit pour lui et limite le détail aux noms, niveaux, paiements et dépenses du jour.
  const admin = createAdminClient();
  const month = await getWorkingMonth();
  const [overview, groups] = await Promise.all([
    getSimpleOverview(admin, day, today, month),
    // Une panne de cette liste ne doit pas cacher les chiffres.
    getSlotRosters(admin, month).catch((error) => {
      console.error("Groupes SVT :", error instanceof Error ? error.message : error);
      return null;
    }),
  ]);
  return <DarijaOverview overview={overview} groups={groups} day={day} today={today} month={month} yesterday={yesterday} isAdmin={profile.role === "admin"} />;
}
