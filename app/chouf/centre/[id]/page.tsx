import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CentreAccounts, CentrePrices } from "@/components/centre-owner";
import { CentreTeam, type TeamSearch } from "@/components/centre-team";
import { ChoufHeader } from "@/components/chouf-header";
import { centrePrices, centreStudents, openCentre, passwords, type Access } from "@/lib/centres";
import { loginEmail } from "@/lib/domain/centres";

export const metadata: Metadata = { title: "Centre" };

export default async function ChoufCentrePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: TeamSearch }) {
  const access: Access = { by: "chouf", id: (await params).id };
  const opened = await openCentre(access);
  if (!opened) notFound();
  const { centre } = opened;
  const [students, prices] = await Promise.all([centreStudents(centre.id), centrePrices(centre.id)]);
  const known = passwords(centre);
  return (
    <main className="ch-page ch-show ct" data-theme-ct={centre.theme} dir="rtl" lang="ar-MA">
      <ChoufHeader title={centre.name} back="/chouf/centres" />
      <div className="ct-owner">
      <CentreAccounts access={access} centre={centre.name} empty={students.length === 0}
        staff={{ email: loginEmail(centre.slug, "staff"), password: known.staff }} eleve={{ email: loginEmail(centre.slug, "eleve"), password: known.eleve }} />
      <CentrePrices access={access} prices={prices} />
      </div>
      <CentreTeam access={access} centreId={centre.id} owner base={`/chouf/centre/${centre.id}/photo`} path={`/chouf/centre/${centre.id}`} search={searchParams} />
    </main>
  );
}
