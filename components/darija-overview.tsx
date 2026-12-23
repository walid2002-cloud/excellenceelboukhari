import Link from "next/link";
import {
  AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Briefcase, CalendarDays, Crown, GraduationCap,
  HandCoins, LogOut, PiggyBank, Sun, Users, Wallet,
} from "lucide-react";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { ListenButton, RefreshOnReturn } from "@/components/listen-button";
import { logout } from "@/lib/actions";
import { formatDay } from "@/lib/dates";
import { dirhamsInDarija as dh, numberToDarija } from "@/lib/domain/darija-numbers";
import { studentsInDarija, type SimpleOverview, type SimpleTeacher } from "@/lib/domain/simple-overview";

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
  const rates = teacher.rates.filter((rate) => rate > 0);
  const n = numberToDarija;
  const say = teacher.isOwner
    ? [
        `نتا عندك ${n(teacher.students)} ديال التلامذ، خلصو ${n(teacher.paidStudents)} ومازال ${n(teacher.unpaidStudents)}.`,
        `دخّلتي للسنتر ${dh(teacher.revenue)}. الخلصة ديالك ${dh(teacher.salary)}، تخلّصتي ${dh(teacher.paidOut)}، وباقي ليك ${dh(teacher.remaining)}.`,
        `السنتر ربح معاك ${dh(teacher.centerShare)}.`,
      ].join(" ")
    : [
        `${teacher.name} عندو ${n(teacher.students)} ديال التلامذ، خلصو ${n(teacher.paidStudents)} ومازال ${n(teacher.unpaidStudents)}.`,
        `دخّل للسنتر ${dh(teacher.revenue)}. الخلصة ديالو ${dh(teacher.salary)}، تخلّص ${dh(teacher.paidOut)}، وباقي ليه ${dh(teacher.remaining)}.`,
        `السنتر ربح معاه ${dh(teacher.centerShare)}.`,
      ].join(" ");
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
        <Row label="شحال دخّل للسنتر" value={<Money value={teacher.revenue} />} tone="t-in" />
        <Row
          label="النسبة ديال الأستاذ"
          value={
            <span className="ch-rate">
              {teacher.percent != null ? <b>{teacher.percent}%</b> : <b>—</b>}
              <small>{rates.length ? `${rates.join(" / ")} درهم على كل تلميذ خلّص` : "ما كاين حتى مبلغ محدد"}</small>
            </span>
          }
        />
        <Row label="خلصة الأستاذ" value={<Money value={teacher.salary} />} tone="t-pay" />
        <Row label="شحال تخلّص" value={<Money value={teacher.paidOut} />} />
        <Row label="شحال باقي ليه" value={<Money value={teacher.remaining} />} tone={teacher.remaining ? "t-out" : undefined} />
        <Row label="شحال ربح السنتر معاه" value={<Money value={teacher.centerShare} />} tone={teacher.centerShare < 0 ? "t-out" : "t-gold"} />
      </dl>
      {teacher.overpaid > 0 ? (
        <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> تخلّص كثر من الخلصة ديالو ب {teacher.overpaid.toLocaleString("fr-FR")} درهم. خاص يتشاف.</p>
      ) : null}
      <span className="ch-bar" aria-hidden="true">
        <i style={{ inlineSize: `${teacher.salary > 0 ? Math.min(100, Math.round((teacher.paidOut / teacher.salary) * 100)) : teacher.paidOut > 0 ? 100 : 0}%` }} />
      </span>
    </InView>
  );
}

/** Page unique en darija, lecture seule : gros chiffres, une couleur par sens, bouton pour écouter. */
export function DarijaOverview({ overview, day, today, yesterday, isAdmin }: {
  overview: SimpleOverview;
  day: string;
  today: string;
  yesterday: boolean;
  isAdmin: boolean;
}) {
  const { teachers, totals, net, owner } = overview;
  const dayName = yesterday ? "البارح" : "اليوم";
  const first = `${today.slice(0, 7)}-01`;

  return (
    <main className="ch-page" dir="rtl" lang="ar-MA">
      <RefreshOnReturn />
      <header className="ch-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.png" alt="Excellence Elboukhari" className="ch-logo" width={150} height={150} />
        <div className="ch-hello">
          <h1>السلام خويا، ميسي ديال SVT 👋</h1>
          <p>هنا تقدر تشوف شحال دخل للسنتر، شحال خرج، خلصة الأساتذة وشحال ربحتي، بلا ما تبدّل حتى حاجة.</p>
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
          <Card tone="in" icon={<ArrowDown size={30} strokeWidth={3} />} name="دخلو" value={overview.day.in} hint="اللي خلّصو التلامذ" />
          <Card tone="out" icon={<ArrowUp size={30} strokeWidth={3} />} name="خرجو" value={overview.day.out} hint="مصاريف السنتر، بلا خلصة الأساتذة" />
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

      <section className="ch-block" aria-labelledby="ch-net">
        <Title
          id="ch-net"
          icon={<PiggyBank size={28} aria-hidden="true" />}
          say={`هاد الشهر دخلو للسنتر ${dh(net.income)}. خلصة الأساتذة ${dh(net.salaries)}، والمصاريف ${dh(net.charges)}. الربح الصافي ديال السنتر هو ${dh(net.profit)}.`}
        >
          شحال ربح السنتر هاد الشهر؟
        </Title>
        <div className="ch-quad">
          <Card tone="in" icon={<ArrowDown size={28} strokeWidth={3} />} name="مجموع المداخيل ديال السنتر" value={net.income} />
          <Card tone="pay" icon={<GraduationCap size={28} />} name="مجموع خلصة الأساتذة" value={net.salaries} hint="اللي تخلّص + اللي باقي" />
          <Card tone="out" icon={<ArrowUp size={28} strokeWidth={3} />} name="مجموع مصاريف السنتر" value={net.charges} />
          <Card tone="gold" icon={<PiggyBank size={28} />} name="الربح الصافي ديال السنتر" value={net.profit} result />
        </div>
      </section>

      <section className="ch-block ch-owner" aria-labelledby="ch-owner">
        <Title
          id="ch-owner"
          icon={<Crown size={28} aria-hidden="true" />}
          say={`خلصتك كأستاذ هي ${dh(owner.salary)}، وربحك من السنتر ${dh(owner.center)}، يعني مجموع الربح ديالك هو ${dh(owner.total)}.`}
        >
          آ ميسي ديال SVT، شحال ربحتي هاد الشهر؟
        </Title>
        <div className="ch-trio">
          <Card tone="pay" icon={<Briefcase size={28} />} name="خلصتك كأستاذ" value={owner.salary} />
          <Card tone="gold" icon={<PiggyBank size={28} />} name="ربحك من السنتر" value={owner.center} result />
          <Card tone="gold" icon={<Crown size={28} />} name="مجموع الربح ديالك" value={owner.total} result />
        </div>
        {owner.salaryMissing ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> {owner.found ? "الخلصة ديالك كأستاذ ما مكتوباش فالسيستيم (0 درهم على كل تلميذ ديال 2BAC SVT)، داكشي علاش باينة 0 درهم. خاصها تتكتب باش يتحسب الربح مزيان." : "ما لقيناش الحساب ديالك كأستاذ فالسيستيم."}</p>
        ) : null}
      </section>

      <section className="ch-block" aria-labelledby="ch-all">
        <Title
          id="ch-all"
          icon={<HandCoins size={28} aria-hidden="true" />}
          say={`الأساتذة دخّلو ${dh(totals.revenue)}. الخلصة ديالهم ${dh(totals.salary)}، تخلّصو ${dh(totals.paid)}، ومازال خاصهم ${dh(totals.remaining)}. السنتر ربح مع كاع الأساتذة ${dh(totals.centerShare)}.`}
        >
          الحساب ديال كاع الأساتذة
        </Title>
        <dl className="ch-rows ch-sum">
          <Row label="مجموع الفلوس اللي دخّلو الأساتذة" value={<Money value={totals.revenue} />} tone="t-in" />
          <Row label="مجموع خلصة الأساتذة" value={<Money value={totals.salary} />} tone="t-pay" />
          <Row label="مجموع الفلوس اللي تخلّصو" value={<Money value={totals.paid} />} />
          <Row label="مجموع الفلوس اللي مازال خاصهم يتخلّصو" value={<Money value={totals.remaining} />} tone={totals.remaining ? "t-out" : undefined} />
          {totals.overpaid > 0 ? <Row label="تخلّصو كثر من الخلصة ديالهم" value={<Money value={totals.overpaid} />} tone="t-out" /> : null}
          <Row label="مجموع ربح السنتر مع كاع الأساتذة" value={<Money value={totals.centerShare} />} tone="t-gold" />
        </dl>
        <p className="ch-date">هاد الربح قبل ما نحيدو مصاريف السنتر.</p>
        {overview.unattributed > 0 ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> {overview.unattributed.toLocaleString("fr-FR")} درهم دخلو هاد الشهر ولكن ما مربوطينش بحتى أستاذ (تلميذ بلا قسم).</p>
        ) : null}
        {overview.unassignedSalaries > 0 ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> {overview.unassignedSalaries.toLocaleString("fr-FR")} درهم ديال الخلصة مكتوبين فالمصاريف بلا سمية الأستاذ. محسوبين فالربح.</p>
        ) : null}
        {overview.missingRules.length ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> ما كاينش مبلغ الخلصة ل: <bdi>{overview.missingRules.join("، ")}</bdi>.</p>
        ) : null}
      </section>

      <section className="ch-block" aria-labelledby="ch-profs">
        <Title id="ch-profs" icon={<GraduationCap size={28} aria-hidden="true" />} say={`عندك ${numberToDarija(teachers.length)} ديال الأساتذة هاد الشهر.`}>
          حساب الأساتذة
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
