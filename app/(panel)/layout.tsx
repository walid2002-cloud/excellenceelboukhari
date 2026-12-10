import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { todayInCasablanca } from "@/lib/dates";
import { getLocale } from "@/lib/i18n/server";
import { isStaff } from "@/lib/roles";
import { Shell } from "@/components/shell";

let lastEnsureAt = 0;
const ENSURE_INTERVAL_MS = 30 * 60 * 1000;

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const [{ supabase, profile }, locale] = await Promise.all([requireUser(), getLocale()]);
  if (isStaff(profile.role) && Date.now() - lastEnsureAt > ENSURE_INTERVAL_MS) {
    lastEnsureAt = Date.now();
    const today = todayInCasablanca();
    after(() => {
      void supabase.rpc("ensure_installments", { p_through: today });
    });
  }
  return (
    <Shell profile={profile} locale={locale}>
      <div className="page">{children}</div>
    </Shell>
  );
}
