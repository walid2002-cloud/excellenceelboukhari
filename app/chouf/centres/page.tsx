import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, School, Users, Wallet } from "lucide-react";
import { Stepper } from "@/components/centre-book";
import { AddCentre, ImportList } from "@/components/centre-owner";
import { ChoufHeader } from "@/components/chouf-header";
import { KeepFresh } from "@/components/keep-fresh";
import { requireViewer } from "@/lib/auth";
import { centreMonth, centrePrices, centreStudents, listCentres } from "@/lib/centres";
import { todayInCasablanca } from "@/lib/dates";
import { centreStats, isMonth, monthLabel, monthMoney, moveMonth } from "@/lib/domain/centre-month";
import { studentsInDarija } from "@/lib/domain/simple-overview";

export const metadata: Metadata = { title: "Centres خرين" };

const Dh = ({ value }: { value: number }) => <><bdi dir="ltr">{value.toLocaleString("fr-FR")}</bdi> <small>درهم</small></>;

/** Les chiffres de chaque centre pour le mois choisi, et leur total. */
async function readCentres(month: string) {
  const before = moveMonth(month, -1);
  const centres = await Promise.all((await listCentres()).map(async ({ id, name, theme }) => {
    const [students, book, last, prices] = await Promise.all([centreStudents(id), centreMonth(id, month), centreMonth(id, before), centrePrices(id)]);
    return { id, name, theme, before: monthMoney(last, prices).total, ...centreStats(students.map((student) => student.id), book, prices) };
  }));
  const sum = (pick: (centre: (typeof centres)[number]) => number) => centres.reduce((total, centre) => total + pick(centre), 0);
  return { centres, total: { money: sum((c) => c.money), before: sum((c) => c.before), students: sum((c) => c.students), paid: sum((c) => c.paid), unpaid: sum((c) => c.unpaid) } };
}

export default async function CentresPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const [{ profile }, { mois }] = await Promise.all([requireViewer(), searchParams]);
  const today = todayInCasablanca();
  const month = isMonth(mois, today) ? mois : today.slice(0, 7);
  const next = moveMonth(month, 1);
  const data = await readCentres(month).catch((error) => {
    console.error("Centres :", error instanceof Error ? error.message : error);
    return null;
  });
  return (
    <main className="ch-page ch-show ct-all" dir="rtl" lang="ar-MA">
      <KeepFresh />
      <ChoufHeader title="فين كتقري خارج Excellence" back={profile.role === "admin" ? "/" : null} />
      {data ? (
        <>
          <ImportList centres={data.centres.map(({ id, name }) => ({ id, name }))} />
          {data.centres.length ? (
            <>
              <Stepper name="الشهر" step={{ label: monthLabel(month), previous: `/chouf/centres?mois=${moveMonth(month, -1)}`, next: isMonth(next, today) ? `/chouf/centres?mois=${next}` : null }} />
              <section className="ct-sum" aria-labelledby="ct-sum">
                <h2 id="ct-sum"><Wallet size={26} aria-hidden="true" /> دخل لجيبك من Centres كاملين</h2>
                <p className="ct-sum-money"><Dh value={data.total.money} /></p>
                <p className="ct-sum-before">الشهر اللي قبل: <b><Dh value={data.total.before} /></b></p>
                <dl>
                  <div><dt>التلامذ</dt><dd>{data.total.students}</dd></div>
                  <div><dt>خلصو</dt><dd>{data.total.paid}</dd></div>
                  <div><dt>ما خلصوش</dt><dd>{data.total.unpaid}</dd></div>
                </dl>
              </section>
            </>
          ) : null}
          <ul className="ct-centres">
            {data.centres.map((centre) => (
              <li key={centre.id} data-theme-ct={centre.theme}>
                <Link href={`/chouf/centre/${centre.id}?v=khlas&mois=${month}`}>
                  <span className="ct-top"><span className="ct-badge" aria-hidden="true"><School /></span><strong><bdi>{centre.name}</bdi></strong><ArrowLeft aria-hidden="true" /></span>
                  <span className="ct-cash">دخل ليك <b><Dh value={centre.money} /></b></span>
                  <span className="ct-bar" aria-hidden="true"><i style={{ width: `${centre.students ? (centre.paid / centre.students) * 100 : 0}%` }} /></span>
                  <span className="ct-nums"><span><Users size={19} aria-hidden="true" /> {studentsInDarija(centre.students)}</span><span>خلصو <b>{centre.paid}</b></span><span>ما خلصوش <b>{centre.unpaid}</b></span></span>
                  {centre.noPrice ? <span className="ct-warn">كتب الثمن ديال الشهر باش يتحسب المدخول</span> : null}
                </Link>
              </li>
            ))}
          </ul>
          {data.centres.length === 0 ? <p className="ct-empty">مازال ما زدتي حتى Centre.</p> : null}
          <AddCentre />
        </>
      ) : <p className="ch-note">ما قدرناش نجيبو Centres دابا. عاود من بعد.</p>}
    </main>
  );
}
