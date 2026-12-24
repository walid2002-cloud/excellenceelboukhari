import Link from "next/link";
import { AlertTriangle, ArrowRight, Crown, FileDown, LogOut } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { TodayCard } from "@/components/today-card";
import { logout } from "@/lib/actions";
import { formatDay } from "@/lib/dates";
import { levelLabel } from "@/lib/format";
import { combinedGain, gainForOwner, monthAfterSalaries, studentsInDarija, type DailyOverview, type SimpleTeacher } from "@/lib/domain/simple-overview";

const Money = ({ value }: { value: number }) => (
  <span className="ch-money"><bdi dir="ltr"><CountUp value={value} whenVisible /></bdi> <small>درهم</small></span>
);

/** Résultat : vert si positif, rouge si négatif. */
const resultTone = (value: number): string => (value < 0 ? " is-neg" : value > 0 ? " is-pos" : "");

const share = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0);

function Title({ id, children, date }: { id: string; children: React.ReactNode; date?: string }) {
  return (
    <div className="ch-title">
      <h2 id={id}>{children}</h2>
      {date ? <p className="ch-date">{date}</p> : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="ch-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function TeacherCard({ teacher }: { teacher: SimpleTeacher }) {
  const gain = gainForOwner(teacher);
  return (
    <InView className={`ch-prof${teacher.isOwner ? " is-owner" : ""}`}>
      <div className="ch-prof-name">
        <strong>
          {teacher.isOwner ? <Crown size={20} aria-hidden="true" /> : null}
          <bdi>{teacher.name}</bdi>
          {teacher.isOwner ? <em>مول السنتر</em> : null}
        </strong>
        <span>{studentsInDarija(teacher.students)}</span>
        <a className="ch-pdf" href={`/chouf/pdf/${teacher.id}`} download aria-label={`هبّط PDF ديال التلامذ ديال ${teacher.name}`}>
          <FileDown size={20} aria-hidden="true" /> <bdi>PDF</bdi> ديال التلامذ
        </a>
      </div>
      <div className="ch-paid">
        <span className="ch-bar" aria-hidden="true"><i style={{ width: `${share(teacher.paidStudents, teacher.students)}%` }} /></span>
        <p>
          <span className="t-in">خلصو <b>{teacher.paidStudents}</b></span>
          <span className={teacher.unpaidStudents > 0 ? "t-out" : undefined}>مازال ما خلصوش <b>{teacher.unpaidStudents}</b></span>
        </p>
      </div>
      {teacher.isOwner ? (
        <div className={`ch-gain${resultTone(gain)}`}>
          <span>فلوس تلامذك كاملة ليك (100٪)</span>
          <Money value={gain} />
        </div>
      ) : (
        <>
          <dl className="ch-month ch-split">
            <div className="ch-in">
              <dt>شحال دخّل للسنتر</dt>
              <dd><Money value={teacher.revenue} /></dd>
            </div>
            <div className="ch-pay">
              <dt>
                الخلصة ديالو
                {teacher.salaryParts?.map((part) => (
                  <small key={`${part.levelCode}-${part.rate}`}>{levelLabel(part.levelCode)}: <bdi dir="ltr">{part.rate}</bdi> درهم × <bdi dir="ltr">{part.count}</bdi> {part.count > 10 ? "تلميذ" : "تلامذ"}</small>
                ))}
              </dt>
              <dd><Money value={teacher.salary} /></dd>
            </div>
            <div className={gain < 0 ? "ch-win-box ch-out" : "ch-win-box"}>
              <dt>شحال بقا للسنتر</dt>
              <dd><Money value={gain} /></dd>
            </div>
          </dl>
          {teacher.salary === 0 && teacher.revenue > 0 ? <p className="ch-note">الخلصة ديالو باقا ما محسوباش، خاصها تتراجع.</p> : null}
          <details className="ch-calc">
            <summary>واش تخلّص؟</summary>
            <dl className="ch-rows">
              <Row label="اللي تخلّص الأستاذ" value={<Money value={teacher.paidOut} />} />
              <Row label="اللي باقي ليه" value={<Money value={teacher.remaining} />} />
            </dl>
            {teacher.overpaid > 0 && <p className="ch-note">تخلّص كثر من حقو بـ {teacher.overpaid.toLocaleString("fr-FR")} درهم.</p>}
          </details>
        </>
      )}
    </InView>
  );
}

/** Page unique en darija, lecture seule : gros chiffres, une couleur par sens. */
export function DarijaOverview({ overview, day, today, yesterday, isAdmin }: {
  overview: DailyOverview;
  day: string;
  today: string;
  yesterday: boolean;
  isAdmin: boolean;
}) {
  const { teachers, net, owner } = overview;
  const gain = combinedGain(teachers);
  const month = monthAfterSalaries(overview);
  const first = `${today.slice(0, 7)}-01`;

  return (
    <main className="ch-page" dir="rtl" lang="ar-MA">
      <RefreshOnReturn today={today} />
      <header className="ch-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.png" alt="Excellence Elboukhari" className="ch-logo" width={150} height={150} />
        <h1>السلام خويا، ميسي ديال SVT 👋</h1>
        {isAdmin ? <Link href="/" className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
      </header>

      <TodayCard overview={overview} day={day} yesterday={yesterday} />

      <section className="ch-block" aria-labelledby="ch-month">
        <Title id="ch-month" date={`من ${formatDay(first, "ar-MA")} حتى ${formatDay(today, "ar-MA")}`}>
          هاد الشهر
        </Title>
        <dl className="ch-month">
          <div className="ch-in">
            <dt>ها شحال دخل</dt>
            <dd><Money value={month.in} /></dd>
          </div>
          <div className="ch-out">
            <dt>ها شحال خرج</dt>
            <dd><Money value={month.charges} /></dd>
          </div>
          <div className="ch-pay">
            <dt>خلصة الأساتذة <small>من غير البوخاري</small></dt>
            <dd><Money value={month.salaries} /></dd>
          </div>
          <div className={month.left < 0 ? "ch-win-box ch-out" : "ch-win-box"}>
            <dt>ها شحال ربحت</dt>
            <dd><Money value={month.left} /></dd>
          </div>
        </dl>
      </section>

      <section className="ch-block" aria-labelledby="ch-all">
        <Title id="ch-all">
          شحال ربحتي هاد الشهر؟
        </Title>
        <div className="ch-win">
          <div className="ch-total">
            <span className="ch-name"><Crown size={24} aria-hidden="true" /> المجموع ديالك</span>
            <Money value={owner.total} />
            <span className="ch-hint">الصافي ديال السنتر مع خلصتك</span>
          </div>
          <dl className="ch-parts">
            <div className={resultTone(net.profit).trim() || undefined}>
              <dt>الصافي ديال السنتر <small>من بعد مصاريف السنتر وخلصة كاع الأساتذة</small></dt>
              <dd><Money value={net.profit} /></dd>
            </div>
            <div className={resultTone(owner.salary).trim() || undefined}>
              <dt><span aria-hidden="true">+</span> خلصتك كأستاذ</dt>
              <dd><Money value={owner.salary} /></dd>
            </div>
          </dl>
        </div>
        <dl className="ch-rows ch-before">
          <Row label="مع كاع الأساتذة، فيها فلوس تلامذك كاملة، قبل المصاريف" value={<Money value={gain} />} />
        </dl>
        {!owner.found && <p className="ch-note">ما لقيناش الحساب ديالك كأستاذ. خاص تراجع المجموع.</p>}
        {overview.missingRules.length > 0 && <p className="ch-note">الحساب مؤقت، كاينين خلصات خاصها تتراجع.</p>}
        <details className="ch-calc">
          <summary>كيفاش تحسب الربح؟</summary>
          <dl className="ch-rows">
            <Row label="كلشي اللي دخل للسنتر" value={<Money value={net.income} />} />
            <Row label="خلصات الأساتذة الآخرين" value={<Money value={net.salaries - owner.salary} />} />
            <Row label="خلصتك كأستاذ" value={<Money value={owner.salary} />} />
            <Row label="مصاريف السنتر" value={<Money value={net.charges} />} />
          </dl>
        {overview.unattributed > 0 ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> {overview.unattributed.toLocaleString("fr-FR")} درهم دخلو هاد الشهر ولكن ما مربوطينش بحتى أستاذ. محسوبين غير فمداخيل السنتر.</p>
        ) : null}
        {overview.unassignedSalaries > 0 ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> {overview.unassignedSalaries.toLocaleString("fr-FR")} درهم ديال الخلصة مكتوبين فالمصاريف بلا سمية الأستاذ. محسوبين فالربح.</p>
        ) : null}
        {overview.missingRules.length ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> خاص تراجع التوزيع ولا الخلصة ديال: <bdi>{overview.missingRules.join("، ")}</bdi>.</p>
        ) : null}
        </details>
      </section>

      <section className="ch-block" aria-labelledby="ch-profs">
        <Title id="ch-profs">
          شحال ربحتي مع كل أستاذ؟
        </Title>
        {teachers.length === 0 ? <p className="ch-date">ما كاين حتى أستاذ هاد الشهر.</p> : null}
        <ul className="ch-profs">
          {teachers.map((teacher) => <li key={teacher.id}><TeacherCard teacher={teacher} /></li>)}
        </ul>
      </section>

      <form action={logout} className="ch-exit">
        <button type="submit"><LogOut size={18} aria-hidden="true" /> خرج</button>
      </form>
    </main>
  );
}
