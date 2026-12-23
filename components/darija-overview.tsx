import { DayDetails } from "@/components/day-details";
import Link from "next/link";
import {
  AlertTriangle, ArrowDown, ArrowRight, ArrowUp, CalendarDays, Crown, GraduationCap,
  HandCoins, LogOut, PiggyBank, Sun, Users, Wallet,
} from "lucide-react";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { ListenButton, RefreshOnReturn } from "@/components/listen-button";
import { logout } from "@/lib/actions";
import { formatDay } from "@/lib/dates";
import { dirhamsInDarija as dh, numberToDarija } from "@/lib/domain/darija-numbers";
import { combinedGain, gainForOwner, studentsInDarija, type DailyOverview, type SimpleTeacher } from "@/lib/domain/simple-overview";

type Tone = "in" | "out" | "left" | "pay" | "gold";

const Money = ({ value }: { value: number }) => (
  <span className="ch-money"><bdi><CountUp value={value} whenVisible /></bdi> <small>درهم</small></span>
);

/** Carte de résultat : vert si positif, rouge si négatif. */
const resultTone = (value: number): string => (value < 0 ? " is-neg" : value > 0 ? " is-pos" : "");

function Card({ tone, icon, name, value, hint, result = false }: {
  tone: Tone; icon: React.ReactNode; name: string; value: number; hint?: string; result?: boolean;
}) {
  return (
    <div className={`ch-tile ch-${tone}${result ? resultTone(value) : ""}`}>
      <span className="ch-icon" aria-hidden="true">{icon}</span>
      <span className="ch-name">{name}</span>
      <Money value={value} />
      {hint ? <span className="ch-hint">{hint}</span> : null}
    </div>
  );
}

function Title({ id, icon, children, say }: { id: string; icon: React.ReactNode; children: React.ReactNode; say: string }) {
  return (
    <div className="ch-title">
      <h2 id={id}>{icon} {children}</h2>
      <ListenButton text={say} />
    </div>
  );
}

const movedSentence = (inn: number, out: number, left: number) =>
  `دخلو للسنتر ${inn ? dh(inn) : "والو"}، ${out ? `وخرجو ${dh(out)}` : "ما خرج والو"}، وبقاو ${left ? dh(left) : "والو"}.`;

function Row({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className={`ch-row${tone ? ` ${tone}` : ""}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function TeacherCard({ teacher }: { teacher: SimpleTeacher }) {
  const gain = gainForOwner(teacher);
  const say = teacher.isOwner
    ? `عندك ${numberToDarija(teacher.students)} ديال التلامذ. اللي خلصو التلامذ ديالك كامل ليك، ${dh(gain)}.`
    : `${teacher.name}، عندو ${numberToDarija(teacher.students)} ديال التلامذ. ربحتي معاه ${dh(gain)}.`;
  return (
    <InView className={`ch-prof${teacher.isOwner ? " is-owner" : ""}`}>
      <div className="ch-prof-head">
        <strong>
          {teacher.isOwner ? <Crown size={20} aria-hidden="true" /> : null} <bdi>{teacher.name}</bdi>
          {teacher.isOwner ? <em>مول السنتر</em> : null}
        </strong>
        <ListenButton small text={say} />
      </div>
      <div className="ch-chips">
        <span><Users size={18} aria-hidden="true" /> {studentsInDarija(teacher.students)}</span>
        <span className="ch-chip-ok">خلصو: <b>{teacher.paidStudents}</b></span>
        <span className="ch-chip-no">مازال ما خلصوش: <b>{teacher.unpaidStudents}</b></span>
      </div>
      <dl className="ch-rows">
        <Row label={teacher.isOwner ? "فلوس تلامذك كاملة ليك (100٪)" : "شحال ربحتي معاه"}
          value={<Money value={gain} />} tone={gain < 0 ? "t-out" : "t-in"} />
      </dl>
      {!teacher.isOwner && (
        <details className="ch-calc">
          <summary>كيفاش تحسبات؟</summary>
          <dl className="ch-rows">
            <Row label="نصيب المواد ديالو من المداخيل" value={<Money value={teacher.revenue} />} />
            <Row label="الخلصة المستحقة اللي نقصنا" value={<Money value={teacher.salary} />} />
            <Row label="اللي تخلّص الأستاذ" value={<Money value={teacher.paidOut} />} />
            <Row label="اللي باقي ليه" value={<Money value={teacher.remaining} />} />
          </dl>
          {teacher.overpaid > 0 && <p className="ch-note">تخلّص كثر من حقو بـ {teacher.overpaid} درهم.</p>}
        </details>
      )}
    </InView>
  );
}

/** Page unique en darija, lecture seule : gros chiffres, une couleur par sens, bouton pour écouter. */
export function DarijaOverview({ overview, day, today, yesterday, isAdmin }: {
  overview: DailyOverview;
  day: string;
  today: string;
  yesterday: boolean;
  isAdmin: boolean;
}) {
  const { teachers, net, owner } = overview;
  const gain = combinedGain(teachers);
  const dayName = yesterday ? "البارح" : "اليوم";
  const first = `${today.slice(0, 7)}-01`;

  return (
    <main className="ch-page" dir="rtl" lang="ar-MA">
      <RefreshOnReturn today={today} />
      <header className="ch-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.png" alt="Excellence Elboukhari" className="ch-logo" width={150} height={150} />
        <div className="ch-hello">
          <h1>السلام خويا، ميسي ديال SVT 👋</h1>
        </div>
        {isAdmin ? <Link href="/" className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
      </header>

      <section className="ch-block" aria-labelledby="ch-day">
        <Title id="ch-day" icon={<Sun size={26} aria-hidden="true" />} say={`السلام آ ميسي ديال SVT، ${dayName} ${movedSentence(overview.day.in, overview.day.out, overview.day.left)}`}>
          {dayName}
        </Title>
        <p className="ch-date">{formatDay(day, "ar-MA")}</p>
        <nav className="ch-switch" aria-label="النهار">
          <Link href="/chouf" scroll={false} aria-current={yesterday ? undefined : "true"}>اليوم</Link>
          <Link href="/chouf?jour=hier" scroll={false} aria-current={yesterday ? "true" : undefined}>البارح</Link>
        </nav>
        <div className="ch-trio" key={day}>
          <DayDetails tone="in" title={`التلامذ اللي تسجلو ${dayName}`} date={formatDay(day, "ar-MA")}
            action="شوف شكون تسجّل" empty="ما تسجّل حتى تلميذ فهاد النهار"
            rows={overview.registrations.map(({ name, level }) => ({ label: name, detail: level }))}
            total={`عدد التلامذ اللي تسجلو: ${overview.registrations.length}`}>
            <span className="ch-icon" aria-hidden="true"><ArrowDown size={30} strokeWidth={3} /></span>
            <span className="ch-name">دخلو</span>
            <Money value={overview.day.in} />
            <span className="ch-hint">اللي خلّصو التلامذ</span>
          </DayDetails>
          <DayDetails tone="out" title={`مصاريف ${dayName}`} date={formatDay(day, "ar-MA")}
            action="شوف المصاريف" empty="ما كاين حتى مصروف فهاد النهار"
            rows={overview.dailyCharges.map(({ label, amount, date }) => ({ label: label + " · " + formatDay(date, "ar-MA"), detail: `${amount.toLocaleString("fr-FR")} درهم` }))}
            total={`المجموع: ${overview.day.out.toLocaleString("fr-FR")} درهم`}>
            <span className="ch-icon" aria-hidden="true"><ArrowUp size={30} strokeWidth={3} /></span>
            <span className="ch-name">خرجو</span>
            <Money value={overview.day.out} />
            <span className="ch-hint">مصاريف السنتر بلا خلصة الأساتذة</span>
          </DayDetails>
          <Card tone="left" icon={<Wallet size={28} />} name="بقاو" value={overview.day.left} hint="دخلو ناقص خرجو" result />
        </div>
      </section>

      <section className="ch-block" aria-labelledby="ch-month">
        <Title id="ch-month" icon={<CalendarDays size={26} aria-hidden="true" />} say={`هاد الشهر ${movedSentence(overview.month.in, overview.month.out, overview.month.left)}`}>
          هاد الشهر
        </Title>
        <p className="ch-date">من {formatDay(first, "ar-MA")} حتى {formatDay(today, "ar-MA")}</p>
        <div className="ch-trio">
          <Card tone="in" icon={<ArrowDown size={30} strokeWidth={3} />} name="دخلو هاد الشهر" value={overview.month.in} />
          <Card tone="out" icon={<ArrowUp size={30} strokeWidth={3} />} name="خرجو هاد الشهر" value={overview.month.out} hint="بلا خلصة الأساتذة" />
          <Card tone="left" icon={<Wallet size={28} />} name="بقاو هاد الشهر" value={overview.month.left} result />
        </div>
      </section>

      <section className="ch-block" aria-labelledby="ch-all">
        <Title id="ch-all" icon={<HandCoins size={28} aria-hidden="true" />}
          say={`مع كاع الأساتذة ربحتي ${dh(gain)} قبل المصاريف. الربح الصافي ديال السنتر ${dh(net.profit)}. ومع خلصتك، المجموع ديالك ${dh(owner.total)}.`}>
          شحال ربحتي هاد الشهر؟
        </Title>
        <div className="ch-trio">
          <Card tone="in" icon={<GraduationCap size={28} />} name="مع كاع الأساتذة" value={gain}
            hint="فيها فلوس تلامذك كاملة، قبل المصاريف" result />
          <Card tone="left" icon={<PiggyBank size={28} />} name="الصافي ديال السنتر" value={net.profit}
            hint="من بعد مصاريف السنتر وخلصة كاع الأساتذة" result />
          <Card tone="gold" icon={<Crown size={28} />} name="المجموع ديالك" value={owner.total}
            hint="الصافي ديال السنتر مع خلصتك" result />
        </div>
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
        <Title id="ch-profs" icon={<GraduationCap size={28} aria-hidden="true" />} say={`عندك ${numberToDarija(teachers.length)} ديال الأساتذة هاد الشهر.`}>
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
