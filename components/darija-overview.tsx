import { DayDetails } from "@/components/day-details";
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, ChevronDown, Crown, LogOut } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { ListenButton, RefreshOnReturn } from "@/components/listen-button";
import { logout } from "@/lib/actions";
import { formatDay } from "@/lib/dates";
import { shiftDay } from "@/lib/domain/caisse";
import { dirhamsInDarija as dh, numberToDarija } from "@/lib/domain/darija-numbers";
import { combinedGain, gainForOwner, studentsInDarija, type DailyOverview, type SimpleTeacher } from "@/lib/domain/simple-overview";

const Money = ({ value }: { value: number }) => (
  <span className="ch-money"><bdi dir="ltr"><CountUp value={value} whenVisible /></bdi> <small>درهم</small></span>
);

/** Résultat : vert si positif, rouge si négatif. */
const resultTone = (value: number): string => (value < 0 ? " is-neg" : value > 0 ? " is-pos" : "");

const share = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0);

function Title({ id, children, date, say }: { id: string; children: React.ReactNode; date?: string; say: string }) {
  return (
    <div className="ch-title">
      <div>
        <h2 id={id}>{children}</h2>
        {date ? <p className="ch-date">{date}</p> : null}
      </div>
      <ListenButton text={say} />
    </div>
  );
}

const movedSentence = (inn: number, out: number, left: number) =>
  `دخلو للسنتر ${inn ? dh(inn) : "والو"}، ${out ? `وخرجو ${dh(out)}` : "ما خرج والو"}، وبقاو ${left ? dh(left) : "والو"}.`;

function Row({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="ch-row">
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
      <div className="ch-prof-name">
        <strong>
          {teacher.isOwner ? <Crown size={20} aria-hidden="true" /> : null}
          <bdi>{teacher.name}</bdi>
          {teacher.isOwner ? <em>مول السنتر</em> : null}
        </strong>
        <span>{studentsInDarija(teacher.students)}</span>
      </div>
      <div className="ch-paid">
        <span className="ch-bar" aria-hidden="true"><i style={{ width: `${share(teacher.paidStudents, teacher.students)}%` }} /></span>
        <p>
          <span className="t-in">خلصو <b>{teacher.paidStudents}</b></span>
          <span className={teacher.unpaidStudents > 0 ? "t-out" : undefined}>مازال ما خلصوش <b>{teacher.unpaidStudents}</b></span>
        </p>
      </div>
      <div className={`ch-gain${resultTone(gain)}`}>
        <span>{teacher.isOwner ? "فلوس تلامذك كاملة ليك (100٪)" : "شحال ربحتي معاه"}</span>
        <Money value={gain} />
      </div>
      <ListenButton small text={say} />
      {!teacher.isOwner && (
        <details className="ch-calc">
          <summary>كيفاش تحسبات؟</summary>
          <dl className="ch-rows">
            <Row label="نصيب المواد ديالو من المداخيل" value={<Money value={teacher.revenue} />} />
            <Row label="الخلصة المستحقة اللي نقصنا" value={<Money value={teacher.salary} />} />
            <Row label="اللي تخلّص الأستاذ" value={<Money value={teacher.paidOut} />} />
            <Row label="اللي باقي ليه" value={<Money value={teacher.remaining} />} />
          </dl>
          {teacher.overpaid > 0 && <p className="ch-note">تخلّص كثر من حقو بـ {teacher.overpaid.toLocaleString("fr-FR")} درهم.</p>}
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
        <h1>السلام خويا، ميسي ديال SVT 👋</h1>
        {isAdmin ? <Link href="/" className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
      </header>

      <section className="ch-hero" aria-labelledby="ch-day">
        <Title id="ch-day" date={formatDay(day, "ar-MA")} say={`السلام آ ميسي ديال SVT، ${dayName} ${movedSentence(overview.day.in, overview.day.out, overview.day.left)}`}>
          {dayName}
        </Title>
        <nav className="ch-switch" aria-label="النهار">
          <Link href="/chouf" scroll={false} aria-current={yesterday ? undefined : "true"}>اليوم</Link>
          <Link href="/chouf?jour=hier" scroll={false} aria-current={yesterday ? "true" : undefined}>البارح</Link>
        </nav>
        <div className="ch-day-grid" key={day}>
          <div className={`ch-big${resultTone(overview.day.left)}`}>
            <span className="ch-name">بقاو</span>
            <Money value={overview.day.left} />
            <span className="ch-hint">دخلو ناقص خرجو</span>
          </div>
          <div className="ch-moves">
            <DayDetails tone="in" title={`التلامذ اللي تسجلو ${dayName}`} date={formatDay(day, "ar-MA")}
              action="شوف شكون تسجّل" empty="ما تسجّل حتى تلميذ فهاد النهار"
              rows={overview.registrations.map(({ name, level }) => ({ label: name, detail: level }))}
              total={`عدد التلامذ اللي تسجلو: ${overview.registrations.length}`}>
              <span className="ch-icon" aria-hidden="true"><ArrowDown size={26} strokeWidth={3} /></span>
              <span className="ch-name">دخلو</span>
              <Money value={overview.day.in} />
              <span className="ch-hint">اللي خلّصو التلامذ</span>
            </DayDetails>
            <DayDetails tone="out" title={`مصاريف ${dayName}`} date={formatDay(day, "ar-MA")}
              action="شوف المصاريف" empty="ما كاين حتى مصروف فهاد النهار"
              rows={overview.dailyCharges.map(({ label, amount, date }) => ({ label: label + " · " + formatDay(date, "ar-MA"), detail: `${amount.toLocaleString("fr-FR")} درهم` }))}
              total={`المجموع: ${overview.day.out.toLocaleString("fr-FR")} درهم`}>
              <span className="ch-icon" aria-hidden="true"><ArrowUp size={26} strokeWidth={3} /></span>
              <span className="ch-name">خرجو</span>
              <Money value={overview.day.out} />
              <span className="ch-hint">مصاريف السنتر بلا خلصة الأساتذة</span>
            </DayDetails>
          </div>
        </div>
      </section>

      <section className="ch-block" aria-labelledby="ch-month">
        <Title id="ch-month" date={`من ${formatDay(first, "ar-MA")} حتى ${formatDay(today, "ar-MA")}`}
          say={`هاد الشهر ${movedSentence(overview.month.in, overview.month.out, overview.month.left)}`}>
          هاد الشهر
        </Title>
        <dl className="ch-month">
          <div className="t-in">
            <dt>دخلو</dt>
            <dd><Money value={overview.month.in} /></dd>
          </div>
          <div className="t-out">
            <dt>خرجو <small>بلا خلصة الأساتذة</small></dt>
            <dd><Money value={overview.month.out} /></dd>
          </div>
          <div className={`ch-month-left${resultTone(overview.month.left)}`}>
            <dt>بقاو</dt>
            <dd><Money value={overview.month.left} /></dd>
          </div>
        </dl>
        {/* Toute la barre = l'argent entré ; la partie rouge = ce qui est sorti. */}
        {overview.month.in > 0 ? (
          <InView className="ch-flow">
            <span className="ch-bar is-tall" aria-hidden="true">
              <i className="is-out" style={{ width: `${share(overview.month.out, overview.month.in)}%` }} />
              <i style={{ width: `${100 - share(overview.month.out, overview.month.in)}%` }} />
            </span>
          </InView>
        ) : null}
      </section>

      <section className="ch-block" aria-labelledby="ch-days">
        <Title id="ch-days" date="كل مصروف فالنهار ديالو، بلا خلصة الأساتذة"
          say={`هاد الشهر خرجو ${overview.month.out ? dh(overview.month.out) : "والو"} فالمصاريف.`}>
          المصاريف نهار بنهار
        </Title>
        <ul className="ch-days">
          {overview.chargeDays.map(({ date, total, charges }) => {
            const recent = date === today ? "اليوم" : date === shiftDay(today, -1) ? "البارح" : null;
            return (
              <li key={date}>
                <details open={recent !== null}>
                  <summary>
                    <span className="ch-day-name">{recent ? <b>{recent}</b> : null} {formatDay(date, "ar-MA")}</span>
                    <span className={total > 0 ? "t-out" : undefined}><Money value={total} /></span>
                    <ChevronDown size={22} aria-hidden="true" />
                  </summary>
                  {charges.length ? (
                    <dl className="ch-rows">
                      {charges.map((charge, index) => (
                        <Row key={index} label={<bdi>{charge.label}</bdi>} value={<Money value={charge.amount} />} />
                      ))}
                    </dl>
                  ) : <p className="ch-date">ما كاين حتى مصروف فهاد النهار</p>}
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="ch-block" aria-labelledby="ch-all">
        <Title id="ch-all"
          say={`مع كاع الأساتذة ربحتي ${dh(gain)} قبل المصاريف. الربح الصافي ديال السنتر ${dh(net.profit)}. ومع خلصتك، المجموع ديالك ${dh(owner.total)}.`}>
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
        <Title id="ch-profs" say={`عندك ${numberToDarija(teachers.length)} ديال الأساتذة هاد الشهر.`}>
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
