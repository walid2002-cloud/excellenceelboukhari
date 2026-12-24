import type { Metadata } from "next";
import { DarijaOverview } from "@/components/darija-overview";
import { requireViewer } from "@/lib/auth";
import { getSimpleOverview } from "@/lib/data";
import { todayInCasablanca } from "@/lib/dates";
import { shiftDay } from "@/lib/domain/caisse";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "حساب السنتر" };

export default async function ChoufPage({ searchParams }: { searchParams: Promise<{ jour?: string }> }) {
  const [{ profile }, params] = await Promise.all([requireViewer(), searchParams]);
  const today = todayInCasablanca();
  const yesterday = params.jour === "hier";
  const day = yesterday ? shiftDay(today, -1) : today;
  // Ce compte n'a aucun droit de lecture dans la base : le serveur lit pour lui et limite le détail aux noms, niveaux, paiements et dépenses du jour.
  const overview = await getSimpleOverview(createAdminClient(), day, today);
  return <DarijaOverview overview={overview} day={day} today={today} yesterday={yesterday} isAdmin={profile.role === "admin"} />;
}
