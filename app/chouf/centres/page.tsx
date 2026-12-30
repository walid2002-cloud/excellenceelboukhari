import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, School } from "lucide-react";
import { AddCentre, ImportList } from "@/components/centre-owner";
import { ChoufHeader } from "@/components/chouf-header";
import { KeepFresh } from "@/components/keep-fresh";
import { requireViewer } from "@/lib/auth";
import { centreStudents, listCentres } from "@/lib/centres";
import { studentsInDarija } from "@/lib/domain/simple-overview";

export const metadata: Metadata = { title: "Centres خرين" };

export default async function CentresPage() {
  const { profile } = await requireViewer();
  const centres = await listCentres()
    .then((list) => Promise.all(list.map(async (centre) => {
      const students = await centreStudents(centre.id);
      return { id: centre.id, name: centre.name, theme: centre.theme, students: students.length, photos: students.filter((student) => student.photo).length };
    })))
    .catch((error) => {
      console.error("Centres :", error instanceof Error ? error.message : error);
      return null;
    });
  return (
    <main className="ch-page ch-show" dir="rtl" lang="ar-MA">
      <KeepFresh />
      <ChoufHeader title="فين كتقري خارج Excellence" back={profile.role === "admin" ? "/" : null} />
      {centres ? (
        <>
          <ImportList centres={centres.map(({ id, name }) => ({ id, name }))} />
          <ul className="ct-centres">
            {centres.map((centre) => (
              <li key={centre.id} data-theme-ct={centre.theme}>
                <Link href={`/chouf/centre/${centre.id}`}>
                  <span className="ct-badge" aria-hidden="true"><School /></span>
                  <strong><bdi>{centre.name}</bdi></strong>
                  <span>{studentsInDarija(centre.students)} · {centre.photos} دارو التصويرة</span>
                  <ArrowLeft className="ct-go" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          {centres.length === 0 ? <p className="ct-empty">مازال ما زدتي حتى Centre.</p> : null}
          <AddCentre />
        </>
      ) : <p className="ch-note">ما قدرناش نجيبو Centres دابا. عاود من بعد.</p>}
    </main>
  );
}
