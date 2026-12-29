import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CentreBoard } from "@/components/centre-board";
import { CentreAccounts } from "@/components/centre-owner";
import { ChoufHeader } from "@/components/chouf-header";
import { centreStudents, openCentre, passwords, type Access } from "@/lib/centres";
import { loginEmail } from "@/lib/domain/centres";

export const metadata: Metadata = { title: "Centre" };

export default async function ChoufCentrePage({ params }: { params: Promise<{ id: string }> }) {
  const access: Access = { by: "chouf", id: (await params).id };
  const opened = await openCentre(access);
  if (!opened) notFound();
  const { centre } = opened;
  const students = await centreStudents(centre.id);
  const known = passwords(centre);
  return (
    <main className="ch-page ch-show ct" data-theme-ct={centre.theme} dir="rtl" lang="ar-MA">
      <ChoufHeader title={centre.name} back="/chouf/centres" />
      <CentreAccounts access={access} centre={centre.name} empty={students.length === 0}
        staff={{ email: loginEmail(centre.slug, "staff"), password: known.staff }} eleve={{ email: loginEmail(centre.slug, "eleve"), password: known.eleve }} />
      <CentreBoard access={access} students={students} base={`/chouf/centre/${centre.id}/photo`} />
    </main>
  );
}
