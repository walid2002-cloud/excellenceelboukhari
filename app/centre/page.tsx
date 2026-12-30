import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { School } from "lucide-react";
import { CentreSpace } from "@/components/centre-board";
import { CentreTeam, type TeamSearch } from "@/components/centre-team";
import { ExitButton } from "@/components/exit-button";
import { logoutCentre } from "@/lib/centre-actions";
import { centreStudents, openCentre } from "@/lib/centres";

export const metadata: Metadata = { title: { absolute: "Centre" } };

/** La seule page des comptes d'un centre : le secrétariat gère la liste, les élèves mettent leur photo et leur numéro. */
export default async function CentrePage({ searchParams }: { searchParams: TeamSearch }) {
  const opened = await openCentre({ by: "centre" });
  if (!opened) redirect("/login");
  const { centre, role } = opened;
  return (
    <main className="ch-page ch-show ct" data-theme-ct={centre.theme} dir="rtl" lang="ar-MA">
      <header className="ct-hero">
        <span className="ct-badge" aria-hidden="true"><School /></span>
        <div>
          <h1><bdi>{centre.name}</bdi></h1>
          <p>{role === "staff" ? "التلامذ، الخلاص والغياب" : "دير التصويرة، Option والنمرة ديالك"}</p>
        </div>
        <ExitButton action={logoutCentre} />
      </header>
      {role === "staff" ? <CentreTeam access={{ by: "centre" }} centreId={centre.id} owner={false} base="/centre/photo" path="/centre" search={searchParams} /> : (
        <CentreSpace base="/centre/photo" students={(await centreStudents(centre.id)).map(({ id, name, photo, option, phone, parentPhone }) => ({ id, name, photo, option, hasPhone: Boolean(phone), hasParent: Boolean(parentPhone) }))} />
      )}
    </main>
  );
}
