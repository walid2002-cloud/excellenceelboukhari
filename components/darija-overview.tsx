import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, CalendarDays, GraduationCap, LogOut, Sun, Users } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { ListenButton, RefreshOnReturn } from "@/components/listen-button";
import { logout } from "@/lib/actions";
import { formatDay, formatMonth } from "@/lib/dates";
import { studentsInDarija, type SimpleOverview } from "@/lib/domain/simple-overview";

const Money = ({ value }: { value: number }) => (
  <span className="ch-money"><bdi><CountUp value={value} whenVisible /></bdi> <small>درهم</small></span>
);

function InOut({ figures }: { figures: { in: number; out: number } }) {
  return (
    <div className="ch-pair">
      <div className="ch-tile ch-in">
        <span className="ch-icon" aria-hidden="true"><ArrowDown size={30} strokeWidth={3} /></span>
        <span className="ch-name">دخلو</span>
        <Money value={figures.in} />
        <span className="ch-hint">الفلوس اللي خلّصو التلامذ</span>
      </div>
      <div className="ch-tile ch-out">
        <span className="ch-icon" aria-hidden="true"><ArrowUp size={30} strokeWidth={3} /></span>
        <span className="ch-name">خرجو</span>
        <Money value={figures.out} />
        <span className="ch-hint">مصاريف السنتر، بلا الأساتذة</span>
      </div>
    </div>
  );
}

/** Page unique en darija, lecture seule : gros chiffres, une couleur par sens, bouton pour écouter. */
export function DarijaOverview({
  overview, day, month, yesterday, previous, hasLastMonth, name, isAdmin,
}: {
  overview: SimpleOverview;
  day: string;
  month: string;
  yesterday: boolean;
  previous: boolean;
  hasLastMonth: boolean;
  name: string;
  isAdmin: boolean;
}) {
  const href = (nextYesterday: boolean, nextPrevious: boolean) => {
    const query = new URLSearchParams();
    if (nextYesterday) query.set("jour", "hier");
    if (nextPrevious) query.set("mois", "passe");
    return query.size ? `/chouf?${query}` : "/chouf";
  };
  const { teachers } = overview;
  const dayName = yesterday ? "البارح" : "اليوم";
  const monthName = previous ? "الشهر اللي فات" : "هاد الشهر";

  return (
    <main className="ch-page" dir="rtl" lang="ar-MA">
      <RefreshOnReturn />
      <header className="ch-head">
        <div>
          <h1>السلام <bdi>{name.split(" ")[0]}</bdi></h1>
          <p>هنا كتشوف فلوس السنتر والأساتذة. غير كتشوف، ما كيتبدّل والو.</p>
        </div>
        {isAdmin ? <Link href="/" className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
      </header>

      <section className="ch-block" aria-labelledby="ch-day">
        <div className="ch-title">
          <h2 id="ch-day"><Sun size={26} aria-hidden="true" /> {dayName}</h2>
          <ListenButton text={`${dayName}، دخلو ${overview.day.in} درهم. وخرجو ${overview.day.out} درهم.`} />
        </div>
        <p className="ch-date">{formatDay(day, "ar-MA")}</p>
        <nav className="ch-switch" aria-label="النهار">
          <Link href={href(false, previous)} scroll={false} aria-current={yesterday ? undefined : "true"}>اليوم</Link>
          <Link href={href(true, previous)} scroll={false} aria-current={yesterday ? "true" : undefined}>البارح</Link>
        </nav>
        <InOut key={day} figures={overview.day} />
      </section>

      <section className="ch-block" aria-labelledby="ch-month">
        <div className="ch-title">
          <h2 id="ch-month"><CalendarDays size={26} aria-hidden="true" /> {monthName}</h2>
          <ListenButton text={`${monthName}، دخلو ${overview.month.in} درهم. وخرجو ${overview.month.out} درهم، بلا الأساتذة.`} />
        </div>
        <p className="ch-date">{formatMonth(month, "ar-MA")}</p>
        {hasLastMonth ? (
          <nav className="ch-switch" aria-label="الشهر">
            <Link href={href(yesterday, false)} scroll={false} aria-current={previous ? undefined : "true"}>هاد الشهر</Link>
            <Link href={href(yesterday, true)} scroll={false} aria-current={previous ? "true" : undefined}>الشهر اللي فات</Link>
          </nav>
        ) : null}
        <InOut key={month} figures={overview.month} />
      </section>

      <section className="ch-block" aria-labelledby="ch-profs">
        <div className="ch-title">
          <h2 id="ch-profs"><GraduationCap size={28} aria-hidden="true" /> الأساتذة</h2>
          <ListenButton text={`الأساتذة شدّو ${overview.received} درهم ${monthName}.`} />
        </div>
        <p className="ch-total">شدّو كاملين {monthName} <Money value={overview.received} /></p>
        {teachers.length === 0 ? <p className="ch-date">ما كاين حتى أستاذ {monthName}.</p> : null}
        <ul className="ch-profs">
          {teachers.map((teacher) => {
            const share = teacher.salary > 0 ? Math.min(100, Math.round((teacher.received / teacher.salary) * 100)) : teacher.received > 0 ? 100 : 0;
            return (
              <li key={teacher.id}>
                <InView className="ch-prof">
                  <div className="ch-prof-head">
                    <strong><bdi>{teacher.name}</bdi></strong>
                    <ListenButton
                      small
                      text={`${teacher.name}. عندو ${studentsInDarija(teacher.students)}. الصالير ديالو ${teacher.salary} درهم. وشدّ ${teacher.received} درهم.`}
                    />
                  </div>
                  <p className="ch-students"><Users size={22} aria-hidden="true" /> {studentsInDarija(teacher.students)}</p>
                  <dl>
                    <div><dt>الصالير</dt><dd><Money value={teacher.salary} /></dd></div>
                    <div className="ch-got"><dt>شدّ</dt><dd><Money value={teacher.received} /></dd></div>
                  </dl>
                  <span className="ch-bar" aria-hidden="true"><i style={{ inlineSize: `${share}%` }} /></span>
                </InView>
              </li>
            );
          })}
        </ul>
      </section>

      <form action={logout} className="ch-exit">
        <button type="submit"><LogOut size={18} aria-hidden="true" /> خرج</button>
      </form>
    </main>
  );
}
