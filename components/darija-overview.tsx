import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Crown, FileDown, GraduationCap, LogOut, Wallet } from "lucide-react";
import { CentreSwitch } from "@/components/centre-switch";
import { PartyCard } from "@/components/chouf-motion";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { MoneyRing } from "@/components/money-ring";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { SlotGroups } from "@/components/slot-groups";
import { TodayCard } from "@/components/today-card";
import { logout } from "@/lib/actions";
import { formatDay, formatMonth } from "@/lib/dates";
import type { SlotRoster } from "@/lib/domain/slot-roster";
import type { ShortStudent } from "@/lib/domain/teacher-sheet";
import { levelLabel } from "@/lib/format";
import { combinedGain, ownerPocket, gainForOwner, monthAfterSalaries, studentsInDarija, type DailyOverview, type SimpleTeacher } from "@/lib/domain/simple-overview";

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

/** Les noms de ceux qui rapportent moins que la part du prof. */
function ShortList({ students }: { students: ShortStudent[] }) {
  const losing = students.filter((student) => !student.early);
  const early = students.filter((student) => student.early);
  return (
    <details className="ch-calc ch-short">
      <summary>شكون دخّل قل من حق الأستاذ؟ <b>{students.length}</b></summary>
      {losing.length > 0 ? (
        <>
          <ul>
            {losing.map((student) => (
              <li key={student.studentId}>
                <strong><bdi>{student.name}</bdi></strong>
                <span className="t-out">ناقصين <b>{student.missing}</b> درهم</span>
                <small>دخّل {student.counted} · الأستاذ خدا {student.salary}</small>
              </li>
            ))}
          </ul>
          <p className="ch-short-total">ناقصين كاملين: <b>{losing.reduce((sum, student) => sum + student.missing, 0).toLocaleString("fr-FR")} درهم</b></p>
        </>
      ) : null}
      {early.length > 0 ? (
        <>
          <p className="ch-note">هادو خلصو قبل هاد الشهر، الفلوس ديالهم ما محسوباش هنا. ماشي خسارة.</p>
          <ul>
            {early.map((student) => <li key={student.studentId}><strong><bdi>{student.name}</bdi></strong><small>الأستاذ خدا {student.salary}</small></li>)}
          </ul>
        </>
      ) : null}
    </details>
  );
}

function TeacherCard({ teacher, index, short }: { teacher: SimpleTeacher; index: number; short: ShortStudent[] }) {
  const gain = gainForOwner(teacher);
  return (
    <InView className={`ch-prof${teacher.isOwner ? " is-owner" : ""}`}>
      <PaidRing teacher={teacher} index={index} />
      <div className="ch-prof-name">
        <strong>
          {teacher.isOwner ? <Crown size={20} aria-hidden="true" /> : null}
          <bdi>{teacher.name}</bdi>
          {teacher.isOwner ? <em>مول Centre</em> : null}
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
              <dt>شحال دخّل لـ Centre</dt>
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
              <dt>شحال بقا لـ Centre</dt>
              <dd><Money value={gain} /></dd>
            </div>
          </dl>
          {teacher.salary === 0 && teacher.revenue > 0 ? <p className="ch-note">الخلصة ديالو باقا ما محسوباش، خاصها تتراجع.</p> : null}
          {short.length > 0 ? <ShortList students={short} /> : null}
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
export function DarijaOverview({ overview, groups, day, today, month: openMonth, yesterday, isAdmin }: {
  overview: DailyOverview & { short: Record<string, ShortStudent[]> };
  groups: { rosters: SlotRoster[]; withoutSlot: number } | null;
  day: string;
  today: string;
  /** Le mois ouvert par l'administrateur. */
  month: string;
  yesterday: boolean;
  isAdmin: boolean;
}) {
  const { teachers, net, owner } = overview;
  const gain = combinedGain(teachers);
  const month = monthAfterSalaries(overview);
  const pocket = ownerPocket(overview);

  return (
    <main className="ch-page ch-show" dir="rtl" lang="ar-MA">
      <RefreshOnReturn today={today} />
      <header className="ch-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.png" alt="Excellence Elboukhari" className="ch-logo" width={150} height={150} />
        <h1>السلام خويا، ميسي ديال SVT <span className="ch-wave">👋</span></h1>
        {isAdmin ? <Link href="/" className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
      </header>
      <CentreSwitch current="excellence" />
      <nav className="cs-jump" aria-label="سير لـ">
        <a href="#ch-day">النهار</a>
        <a href="#ch-month">الشهر</a>
        <a href="#ch-all">الربح</a>
        <a href="#ch-slots">الكروبات</a>
        <a href="#ch-profs">الأساتذة</a>
      </nav>

      <TodayCard overview={overview} day={day} yesterday={yesterday} show />

      <InView className="ch-reveal">
      <section className="ch-block" aria-labelledby="ch-month">
        <Title id="ch-month" date={formatMonth(openMonth, "ar-MA")}>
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
            <span className="ch-name"><Crown size={24} aria-hidden="true" /> شاط ليك فجيبك</span>
            <Money value={owner.total} />
            <span className="ch-hint">من Excellence، من بعد كلشي</span>
          </PartyCard>
          <dl className="ch-parts">
            <div className={resultTone(pocket.fromTeachers).trim() || undefined}>
              <dt>رباحك من الأساتذة <small>من بعد الخلصة ديالهم</small></dt>
              <dd><Money value={pocket.fromTeachers} /></dd>
            </div>
            <div className={resultTone(pocket.subject).trim() || undefined}>
              <dt><span aria-hidden="true">+</span> رباحك فمادتك SVT <small>فلوس تلامذك كاملة</small></dt>
              <dd><Money value={pocket.subject} /></dd>
            </div>
            <div className="is-neg">
              <dt><span aria-hidden="true">−</span> مصاريف Centre</dt>
              <dd><Money value={pocket.charges} /></dd>
            </div>
            {pocket.other !== 0 ? (
              <div className={resultTone(pocket.other).trim() || undefined}>
                <dt>{pocket.other > 0 ? "+" : "−"} فلوس بلا سمية الأستاذ <small>خاصها تتراجع</small></dt>
                <dd><Money value={Math.abs(pocket.other)} /></dd>
              </div>
            ) : null}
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
            <Row label="كلشي اللي دخل لـ Centre" value={<Money value={net.income} />} />
            <Row label="خلصات الأساتذة الآخرين" value={<Money value={net.salaries - owner.salary} />} />
            <Row label="خلصتك كأستاذ" value={<Money value={owner.salary} />} />
            <Row label="مصاريف Centre" value={<Money value={net.charges} />} />
          </dl>
        {overview.unattributed > 0 ? (
          <p className="ch-note"><AlertTriangle size={18} aria-hidden="true" /> {overview.unattributed.toLocaleString("fr-FR")} درهم دخلو هاد الشهر ولكن ما مربوطينش بحتى أستاذ. محسوبين غير فمداخيل Centre.</p>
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
        <Title id="ch-slots" date={`شكون خلّص شهر ${formatMonth(openMonth, "ar-MA")}`}>
          الكروبات ديال SVT
        </Title>
        {groups ? <SlotGroups rosters={groups.rosters} withoutSlot={groups.withoutSlot} /> : <p className="ch-note">ما قدرناش نجيبو الكروبات دابا. عاود من بعد.</p>}
      </section>
      </InView>

      <section className="ch-block ch-team" aria-labelledby="ch-profs">
        <Title id="ch-profs">
          شحال ربحتي مع كل أستاذ؟
        </Title>
        {teachers.length === 0 ? <p className="ch-date">ما كاين حتى أستاذ هاد الشهر.</p> : null}
        <ul className="ch-profs">
          {teachers.map((teacher, index) => <li key={teacher.id} className={teacher.isOwner ? "is-owner" : undefined}><TeacherCard teacher={teacher} index={index} short={overview.short[teacher.id] ?? []} /></li>)}
        </ul>
      </section>

      <form action={logout} className="ch-exit">
        <button type="submit"><LogOut size={18} aria-hidden="true" /> خرج</button>
      </form>
    </main>
  );
}
