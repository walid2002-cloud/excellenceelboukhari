import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogOut, School } from "lucide-react";
import { CentreBoard, CentreSpace } from "@/components/centre-board";
import { logoutCentre } from "@/lib/centre-actions";
import { centreStudents, openCentre } from "@/lib/centres";

export const metadata: Metadata = { title: { absolute: "Centre" } };

/** La seule page des comptes d'un centre : le secrétariat gère la liste, les élèves mettent leur photo et leur numéro. */
export default async function CentrePage() {
  const opened = await openCentre({ by: "centre" });
  if (!opened) redirect("/login");
  const { centre, role } = opened;
  const students = await centreStudents(centre.id);
  return (
    <main className="ch-page ch-show ct" data-theme-ct={centre.theme} dir="rtl" lang="ar-MA">
      <header className="ct-hero">
        <span className="ct-badge" aria-hidden="true"><School /></span>
        <div>
          <h1><bdi>{centre.name}</bdi></h1>
          <p>{role === "staff" ? "الليستة ديال التلامذ" : "حط التصويرة والنمرة ديالك"}</p>
        </div>
      </header>
      {role === "staff" ? <CentreBoard access={{ by: "centre" }} students={students} base="/centre/photo" /> : (
        <CentreSpace base="/centre/photo" students={students.map(({ id, name, photo, phone, parentPhone }) => ({ id, name, photo, hasPhone: Boolean(phone), hasParent: Boolean(parentPhone) }))} />
      )}
      <form action={logoutCentre} className="ch-exit">
        <button type="submit"><LogOut size={18} aria-hidden="true" /> خرج</button>
      </form>
    </main>
  );
}
