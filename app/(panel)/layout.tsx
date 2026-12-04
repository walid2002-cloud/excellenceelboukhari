import { requireUser } from "@/lib/auth";
import { todayInCasablanca } from "@/lib/dates";
import { isStaff } from "@/lib/roles";
import { Shell } from "@/components/shell";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireUser();
  if (isStaff(profile.role)) {
    await supabase.rpc("ensure_installments", { p_through: todayInCasablanca() });
  }
  return (
    <Shell profile={profile}>
      <div className="page">{children}</div>
    </Shell>
  );
}
