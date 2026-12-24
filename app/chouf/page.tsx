import type { Metadata } from "next";
import { cookies } from "next/headers";
import { DarijaOverview } from "@/components/darija-overview";
import { requireViewer } from "@/lib/auth";
import { getSimpleOverview } from "@/lib/data";
import { todayInCasablanca } from "@/lib/dates";
import { shiftDay } from "@/lib/domain/caisse";
import { LOCALE_COOKIE } from "@/lib/i18n/core";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "حساب السنتر" };

export default async function ChoufPage({ searchParams }: { searchParams: Promise<{ jour?: string }> }) {
  const [{ profile }, params, jar] = await Promise.all([requireViewer(), searchParams, cookies()]);
  const today = todayInCasablanca();
  const yesterday = params.jour === "hier";
  const day = yesterday ? shiftDay(today, -1) : today;
  // Ce compte n'a aucun droit de lecture dans la base : le serveur lit pour lui et limite le détail aux noms, niveaux, paiements et dépenses du jour.
  const overview = await getSimpleOverview(createAdminClient(), day, today);
  // Cette page est en darija par défaut : la carte du jour ne passe en français que si on l'a choisi.
  const locale = jar.get(LOCALE_COOKIE)?.value === "fr" ? "fr" : "ar";
  return <DarijaOverview overview={overview} day={day} today={today} yesterday={yesterday} isAdmin={profile.role === "admin"} locale={locale} />;
}
