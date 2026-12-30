import Link from "next/link";
import { CalendarX, UsersRound, Wallet } from "lucide-react";
import { CentreBoard } from "@/components/centre-board";
import { CentreAbsences, CentrePay, type MonthView } from "@/components/centre-book";
import { centreMonth, centrePrices, centreStudents, type Access } from "@/lib/centres";
import { todayInCasablanca } from "@/lib/dates";
import { isDay, isMonth, isSingle, monthMoney, moveDay, moveMonth } from "@/lib/domain/centre-month";

const ZONE = "Africa/Casablanca";
const monthName = new Intl.DateTimeFormat("ar-MA", { month: "long", timeZone: "UTC" });
const dayName = new Intl.DateTimeFormat("ar-MA", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const short = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: ZONE });

export type TeamSearch = Promise<Record<string, string | string[] | undefined>>;

/** Les trois pages d'un centre : la liste, les paiements et les absences. Les montants ne partent qu'au propriétaire. */
export async function CentreTeam({ access, centreId, owner, base, path, search }: { access: Access; centreId: string; owner: boolean; base: string; path: string; search: TeamSearch }) {
  const { v, mois, jour } = await search;
  const today = todayInCasablanca();
  const tab = v === "khlas" || v === "ghyab" ? v : "liste";
  const day = isDay(jour, today) ? jour : today;
  const month = tab === "khlas" && isMonth(mois, today) ? mois : tab === "ghyab" ? day.slice(0, 7) : today.slice(0, 7);
  const [students, book, prices] = await Promise.all([centreStudents(centreId), centreMonth(centreId, month), centrePrices(centreId)]);
  const view: MonthView = { paid: book.paid.map(({ id, pack, at }) => ({ id, pack, on: short.format(at) })), absences: book.absences, single: isSingle(prices) };
  const money = owner && tab === "khlas" ? monthMoney(book, prices) : null;
  const known = new Set(students.map((student) => student.id));
  const removed = book.paid.filter((paid) => !known.has(paid.id)).length;
  const next = moveMonth(month, 1);
  const monthDate = new Date(`${month}-01T12:00:00Z`);
  return (
    <>
      <nav className="ct-tabs" aria-label="Centre">
        {([["liste", "التلامذ", path, UsersRound], ["khlas", "الخلاص", `${path}?v=khlas`, Wallet], ["ghyab", "الغياب", `${path}?v=ghyab`, CalendarX]] as const).map(([id, label, href, Icon]) => (
          <Link key={id} href={href} scroll={false} aria-current={tab === id ? "page" : undefined}><Icon size={24} aria-hidden="true" /> {label}</Link>
        ))}
      </nav>
      {tab === "liste" ? <CentreBoard access={access} students={students} base={base} month={view} /> : null}
      {tab === "khlas" ? (
        <CentrePay key={month} access={access} students={students} base={base} month={month} view={view} step={{
          label: `شهر ${monthDate.getUTCMonth() + 1} · ${monthName.format(monthDate)} ${month.slice(0, 4)}`,
          previous: `${path}?v=khlas&mois=${moveMonth(month, -1)}`, next: isMonth(next, today) ? `${path}?v=khlas&mois=${next}` : null,
        }}>
          {money ? (
            <p className="ct-money">دخل فهاد الشهر <b><bdi dir="ltr">{money.total}</bdi> درهم</b>
              {removed ? <small>فيهم {removed} تمسحو من الليستة.</small> : null}
              {!prices.solo ? <small>كتب الثمن الفوق باش يتحسب.</small> : null}
            </p>
          ) : null}
        </CentrePay>
      ) : null}
      {tab === "ghyab" ? (
        <CentreAbsences access={access} students={students} base={base} day={day} today={today} path={path} view={view} step={{
          label: `${day === today ? "اليوم · " : ""}${dayName.format(new Date(`${day}T12:00:00Z`))}`,
          previous: `${path}?v=ghyab&jour=${moveDay(day, -1)}`, next: day < today ? `${path}?v=ghyab&jour=${moveDay(day, 1)}` : null,
        }} />
      ) : null}
    </>
  );
}
