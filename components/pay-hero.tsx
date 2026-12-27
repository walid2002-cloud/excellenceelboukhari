import { Hourglass, PhoneCall } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { levelLabel } from "@/lib/format";

export type HeroLevel = { code: string; color: string; count: number };

/** Cercle qui se dessine : combien d'élèves ont payé, une couleur par niveau. */
export function PaidHero({ levels, total, reductions }: { levels: HeroLevel[]; total: number; reductions: number }) {
  const count = levels.reduce((sum, level) => sum + level.count, 0);
  const shown = levels.filter((level) => level.count > 0);
  const gap = shown.length > 1 ? 1.2 : 0;
  let start = 0;
  return (
    <section className="pb-hero" aria-label="اللي خلصو">
      <div className="pb-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle className="pb-ring-bg" cx="60" cy="60" r="50" />
          <g className="pb-ring-arcs">
            {shown.map((level, index) => {
              const share = (level.count / count) * 100;
              const arc = (
                <circle key={level.code} cx="60" cy="60" r="50" pathLength={100} strokeDashoffset={-start}
                  strokeDasharray={`${Math.max(.5, share - gap)} 100`} style={{ ["--i" as string]: index, ["--c" as string]: level.color }} />
              );
              start += share;
              return arc;
            })}
          </g>
        </svg>
        <p><strong><CountUp value={count} /></strong><span>خلصو</span></p>
      </div>
      <ul className="pb-legend">
        {shown.map((level, index) => (
          <li key={level.code} style={{ ["--c" as string]: level.color, ["--w" as string]: `${(level.count / Math.max(...shown.map((row) => row.count))) * 100}%`, ["--i" as string]: index }}>
            <span>{levelLabel(level.code)}</span><b>{level.count}</b><i aria-hidden="true" />
          </li>
        ))}
      </ul>
      <dl>
        <div><dt>شحال عطاو</dt><dd><CountUp value={total} /> <small>درهم</small></dd></div>
        <div><dt>عندهم ريدكسيون</dt><dd><CountUp value={reductions} /></dd></div>
      </dl>
    </section>
  );
}

/** Ceux qui sont encore dans les 5 jours : combien d'élèves à chaque jour de retard. */
export function LateHero({ days, lateDays, total }: { days: number[]; lateDays: number; total: number }) {
  const steps = Array.from({ length: lateDays }, (_, index) => ({ day: index + 1, count: days.filter((value) => value === index + 1).length }));
  const most = Math.max(1, ...steps.map((step) => step.count));
  return (
    <section className="pb-hero is-late" aria-label="اللي ما خلصوش">
      <div className="pb-orb" aria-hidden="true"><Hourglass size={54} /></div>
      <div>
        <h2>شحال من نهار فات ليهم؟</h2>
        <ol className="pb-steps">
          {steps.map((step) => (
            <li key={step.day} style={{ ["--h" as string]: `${(step.count / most) * 100}%`, ["--i" as string]: step.day }}>
              <b>{step.count}</b><i aria-hidden="true" /><span>نهار {step.day}</span>
            </li>
          ))}
        </ol>
      </div>
      <dl>
        <div><dt>شحال من تلميذ</dt><dd><CountUp value={days.length} /></dd></div>
        <div><dt>الفلوس ديالهم</dt><dd><CountUp value={total} /> <small>درهم</small></dd></div>
      </dl>
    </section>
  );
}

/** Ceux qui ont dépassé 5 jours : le téléphone sonne. */
export function GoneHero({ count, lateDays, total }: { count: number; lateDays: number; total: number }) {
  return (
    <section className="pb-hero is-gone" aria-label="اللي ما بقاوش معانا">
      <div className="pb-orb" aria-hidden="true"><i /><i /><PhoneCall size={54} /></div>
      <div>
        <h2>هادو فاتو {lateDays} أيام، صوني ليهم</h2>
        <p>سولهم علاش ما بقاوش كيجيو، وكتب الجواب ديالهم التحت.</p>
      </div>
      <dl>
        <div><dt>شحال من تلميذ</dt><dd><CountUp value={count} /></dd></div>
        <div><dt>الفلوس ديالهم</dt><dd><CountUp value={total} /> <small>درهم</small></dd></div>
      </dl>
    </section>
  );
}

/** La part des élèves qui ont leur photo, et ce qui manque dans chaque niveau. */
export function PhotoHero({ total, missing, levels }: { total: number; missing: number; levels: { code: string; color: string; total: number; missing: number }[] }) {
  const done = total > 0 ? ((total - missing) / total) * 100 : 0;
  return (
    <section className="pb-hero is-photo" aria-label="التصاور ديال التلامذ">
      <div className="pb-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle className="pb-ring-bg" cx="60" cy="60" r="50" />
          <g className="pb-ring-arcs">
            {done > 0 ? <circle cx="60" cy="60" r="50" pathLength={100} strokeDasharray={`${done} 100`} style={{ ["--i" as string]: 0, ["--c" as string]: "#2ac3a2" }} /> : null}
          </g>
        </svg>
        <p><strong><CountUp value={missing} /></strong><span>بلا تصويرة</span></p>
      </div>
      <ul className="pb-legend">
        {levels.map((level, index) => (
          <li key={level.code} style={{ ["--c" as string]: "#2ac3a2", ["--w" as string]: `${((level.total - level.missing) / level.total) * 100}%`, ["--i" as string]: index }}>
            <span>{levelLabel(level.code)}</span><b>{level.missing === 0 ? "كاملين دايرينها" : `باقين ${level.missing}`}</b><em aria-hidden="true"><i /></em>
          </li>
        ))}
      </ul>
      <dl>
        <div><dt>دايرين التصويرة</dt><dd><CountUp value={total - missing} /></dd></div>
        <div><dt>التلامذ كاملين</dt><dd><CountUp value={total} /></dd></div>
      </dl>
    </section>
  );
}
