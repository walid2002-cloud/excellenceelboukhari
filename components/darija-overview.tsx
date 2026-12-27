import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Crown, FileDown, GraduationCap, Layers, LogOut, Wallet } from "lucide-react";
import { PartyCard } from "@/components/chouf-motion";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { MoneyRing } from "@/components/money-ring";
import { MoneyStory } from "@/components/money-story";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { SlotGroups } from "@/components/slot-groups";
import { TodayCard } from "@/components/today-card";
import { logout } from "@/lib/actions";
import { formatDay, formatMonth } from "@/lib/dates";
import type { SlotRoster } from "@/lib/domain/slot-roster";
import { levelLabel } from "@/lib/format";
import { combinedGain, monthAfterSalaries, studentsInDarija, type SimpleTeacher } from "@/lib/domain/simple-overview";
import { dh, storyText } from "@/lib/domain/student-money";
import type { MoneyView } from "@/lib/data";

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

/** Initiales du prof dans un cercle qui se remplit selon le nombre d'élèves qui ont payé. */
function PaidRing({ teacher, index }: { teacher: SimpleTeacher; index: number }) {
  const initials = teacher.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  return (
    <span className="ch-face" data-tone={index % 4} aria-hidden="true">
      <svg viewBox="0 0 72 72">
        <circle className="is-track" cx="36" cy="36" r="32" />
        {teacher.paidStudents > 0 ? <circle className="is-paid" cx="36" cy="36" r="32" pathLength={100} style={{ "--len": share(teacher.paidStudents, teacher.students) } as React.CSSProperties} /> : null}
      </svg>
      <b>{initials}</b>
    </span>
  );
}

function TeacherCard({ teacher, index, story, month }: { teacher: SimpleTeacher; index: number; story?: MoneyView["stories"][string]; month: string }) {
  const { solo, packs } = teacher;
  const blocks = story ? [
    { heading: teacher.isOwner ? "اللي كيقراو غير عندك" : "اللي كيقراو غير عندو", parts: story.solo, total: solo.gain },
    { heading: "الباكات اللي هو فيهم", hint: "هاد الربح مشترك مع الأساتذة الآخرين. فالمجموع كيتحسب مرة وحدة.", parts: story.packs, total: packs.gain },
  ] : [];
  const origin = solo.students + packs.students > 0 ? (
    <MoneyStory blocks={blocks} text={storyText(
      `الحساب ديال ${teacher.name.trim()} · ${month}`,
      blocks.map(({ heading, parts, total }) => ({ heading, parts, total: `بقا للسنتر: ${dh(total)}` })),
      studentsInDarija,
      teacher.isOwner ? [] : [`الخلصة ديالو: ${dh(teacher.salary)}`],
    )} />
  ) : null;
  const packBox = packs.students > 0 ? (
    <div className={packs.gain < 0 ? "ch-win-box ch-out" : "ch-packs-box"}>
      <dt>الربح ديال الباكات <small>{studentsInDarija(packs.students)} · الباك كامل، مشترك مع الأساتذة الآخرين</small></dt>
      <dd><Money value={packs.gain} /></dd>
    </div>
  ) : null;
  return (
    <InView className={`ch-prof${teacher.isOwner ? " is-owner" : ""}`}>
      <PaidRing teacher={teacher} index={index} />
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
        <>
          <dl className="ch-month ch-split">
            <div className="ch-win-box">
              <dt>اللي كيقراو غير عندك <small>{studentsInDarija(solo.students)} · فلوسهم كاملة ليك</small></dt>
              <dd><Money value={solo.gain} /></dd>
            </div>
            {packBox}
          </dl>
          {origin}
        </>
      ) : (
        <>
          <dl className="ch-month ch-split">
            <div className="ch-pay">
              <dt>
                الخلصة ديالو
                {teacher.salaryParts?.map((part) => (
                  <small key={`${part.levelCode}-${part.rate}`}>{levelLabel(part.levelCode)}: <bdi dir="ltr">{part.rate}</bdi> درهم × <bdi dir="ltr">{part.count}</bdi> {part.count > 10 ? "تلميذ" : "تلامذ"}</small>
                ))}
              </dt>
              <dd><Money value={teacher.salary} /></dd>
            </div>
            {solo.students > 0 ? (
              <div className={solo.gain < 0 ? "ch-win-box ch-out" : "ch-win-box"}>
                <dt>ربحنا معاه بوحدو <small>{studentsInDarija(solo.students)} كيقراو غير عندو · {dh(solo.paid)} − {dh(solo.teachers)}</small></dt>
                <dd><Money value={solo.gain} /></dd>
              </div>
            ) : null}
            {packBox}
          </dl>
          {teacher.salary === 0 && solo.paid + packs.paid > 0 ? <p className="ch-note">الخلصة ديالو باقا ما محسوباش، خاصها تتراجع.</p> : null}
          {origin}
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
export function DarijaOverview({ overview, groups, day, today, yesterday, isAdmin }: {
  overview: MoneyView;
  groups: { rosters: SlotRoster[]; withoutSlot: number } | null;
  day: string;
  today: string;
  yesterday: boolean;
  isAdmin: boolean;
}) {
  const { teachers, net, owner, packs } = overview;
  const gain = combinedGain(teachers, packs);
  const month = monthAfterSalaries(overview);
  const first = `${today.slice(0, 7)}-01`;

  return (
    <main className="ch-page ch-show" dir="rtl" lang="ar-MA">
      <div className="ch-sky" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <RefreshOnReturn today={today} />
      <header className="ch-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.png" alt="Excellence Elboukhari" className="ch-logo" width={150} height={150} />
        <h1>السلام خويا، ميسي ديال SVT <span className="ch-wave">👋</span></h1>
        {isAdmin ? <Link href="/" className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
      </header>

      <TodayCard overview={overview} day={day} yesterday={yesterday} show />

      <InView className="ch-reveal">
      <section className="ch-block" aria-labelledby="ch-month">
        <Title id="ch-month" date={`من ${formatDay(first, "ar-MA")} حتى ${formatDay(today, "ar-MA")}`}>
          هاد الشهر
        </Title>
        <div className="ch-flow">
        <MoneyRing income={month.in} charges={month.charges} salaries={month.salaries} left={month.left} />
        <dl className="ch-month">
          <div className="ch-in">
            <dt><ArrowDown aria-hidden="true" />ها شحال دخل</dt>
            <dd><Money value={month.in} /></dd>
          </div>
          <div className="ch-out">
            <dt><ArrowUp aria-hidden="true" />ها شحال خرج</dt>
            <dd><Money value={month.charges} /></dd>
          </div>
          <div className="ch-pay">
            <dt><GraduationCap aria-hidden="true" /><span>خلصة الأساتذة <small>من غير البوخاري</small></span></dt>
            <dd><Money value={month.salaries} /></dd>
          </div>
          <div className={month.left < 0 ? "ch-win-box ch-out" : "ch-win-box"}>
            <dt><Wallet aria-hidden="true" />ها شحال ربحت</dt>
            <dd><Money value={month.left} /></dd>
          </div>
        </dl>
        </div>
      </section>
      </InView>

      <InView className="ch-reveal">
      <section className="ch-block" aria-labelledby="ch-all">
        <Title id="ch-all">
          شحال ربحتي هاد الشهر؟
        </Title>
        <div className="ch-win">
          <PartyCard className={`ch-total${owner.total < 0 ? " is-loss" : ""}`} party={owner.total > 0}>
            <span className="ch-name"><Crown size={24} aria-hidden="true" /> المجموع ديالك</span>
            <Money value={owner.total} />
            <span className="ch-hint">الصافي ديال السنتر مع خلصتك</span>
          </PartyCard>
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
      </InView>

      <InView className="ch-reveal">
      <section className="ch-block" aria-labelledby="ch-slots">
        <Title id="ch-slots" date={`شكون خلّص شهر ${formatMonth(first, "ar-MA")}`}>
          الكروبات ديال SVT
        </Title>
        {groups ? <SlotGroups rosters={groups.rosters} withoutSlot={groups.withoutSlot} /> : <p className="ch-note">ما قدرناش نجيبو الكروبات دابا. عاود من بعد.</p>}
      </section>
      </InView>

      {packs.students > 0 ? (
        <InView className="ch-reveal">
        <section className="ch-block" aria-labelledby="ch-packs">
          <Title id="ch-packs" date={`${studentsInDarija(packs.students)} عندهم كثر من أستاذ واحد`}>شحال ربحتي من الباكات؟</Title>
          <dl className="ch-month ch-split ch-packs">
            <div className="ch-in">
              <dt><Layers aria-hidden="true" />شحال خلصو</dt>
              <dd><Money value={packs.paid} /></dd>
            </div>
            <div className="ch-pay">
              <dt><GraduationCap aria-hidden="true" /><span>خداو الأساتذة <small>من غير البوخاري</small></span></dt>
              <dd><Money value={packs.teachers} /></dd>
            </div>
            <div className={packs.gain < 0 ? "ch-win-box ch-out" : "ch-win-box"}>
              <dt><Wallet aria-hidden="true" />اللي بقا ليك</dt>
              <dd><Money value={packs.gain} /></dd>
            </div>
          </dl>
          <MoneyStory
            blocks={[{ heading: "كل باك بالحساب ديالو", parts: packs.story, total: packs.gain }]}
            text={storyText(`الحساب ديال الباكات · ${formatMonth(first)}`, [{ heading: "شحال خلّص التلميذ، ناقص الأساتذة ديالو", parts: packs.story, total: `المجموع اللي بقا: ${dh(packs.gain)}` }], studentsInDarija)}
          />
        </section>
        </InView>
      ) : null}

      <section className="ch-block ch-team" aria-labelledby="ch-profs">
        <Title id="ch-profs">
          شحال ربحتي مع كل أستاذ؟
        </Title>
        {teachers.length === 0 ? <p className="ch-date">ما كاين حتى أستاذ هاد الشهر.</p> : null}
        <ul className="ch-profs">
          {teachers.map((teacher, index) => <li key={teacher.id} className={teacher.isOwner ? "is-owner" : undefined}><TeacherCard teacher={teacher} index={index} story={overview.stories[teacher.id]} month={formatMonth(first)} /></li>)}
        </ul>
      </section>

      <form action={logout} className="ch-exit">
        <button type="submit"><LogOut size={18} aria-hidden="true" /> خرج</button>
      </form>
    </main>
  );
}
