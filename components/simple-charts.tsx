import Link from "next/link";
import { Check, Clock } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import { barSize } from "@/lib/domain/insights";
import { formatDh } from "@/lib/format";

export type ChartBar = { key: string; label: string; hint?: string; value: number; href?: string; strong?: boolean };

/** Barres debout : la plus haute = le plus d'argent. Le chiffre est écrit au-dessus de chacune. */
export function Columns({ bars }: { bars: ChartBar[] }) {
  const max = Math.max(...bars.map((bar) => bar.value));
  return (
    <InView className="sc-cols">
      {bars.map((bar, index) => {
        const content = (
          <>
            <span className="sc-area">
              <b>{new Intl.NumberFormat("fr-FR").format(bar.value)}</b>
              <i style={{ height: `${barSize(bar.value, max) * 0.8}%`, animationDelay: `${index * 90}ms` }} />
            </span>
            <strong>{bar.label}</strong>
            {bar.hint ? <small>{bar.hint}</small> : null}
          </>
        );
        const props = { className: bar.strong ? "is-strong" : undefined, title: `${bar.label}: ${formatDh(bar.value)}` };
        return bar.href ? <Link key={bar.key} href={bar.href} {...props}>{content}</Link> : <div key={bar.key} {...props}>{content}</div>;
      })}
    </InView>
  );
}

/** Barres couchées, de la plus grande à la plus petite. */
export function Rows({ bars }: { bars: ChartBar[] }) {
  const max = Math.max(...bars.map((bar) => bar.value));
  return (
    <InView className="sc-rows">
      {bars.map((bar, index) => (
        <div key={bar.key} title={`${bar.label}: ${formatDh(bar.value)}`}>
          <p><strong><bdi>{bar.label}</bdi></strong><b>{formatDh(bar.value)}</b></p>
          <span><i style={{ width: `${barSize(bar.value, max)}%`, animationDelay: `${index * 90}ms` }} /></span>
        </div>
      ))}
    </InView>
  );
}

/** Rond des élèves : vert = a payé, rouge = pas encore. */
export function PaidRing({ paid, unpaid }: { paid: number; unpaid: number }) {
  const total = paid + unpaid;
  const share = total > 0 ? (paid / total) * 100 : 0;
  // Petit blanc entre les deux couleurs, seulement s'il y en a deux.
  const gap = paid > 0 && unpaid > 0 ? 1.2 : 0;
  return (
    <InView className="sc-ring">
      <div role="img" aria-label={`${paid} خلصو، ${unpaid} مازال`}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {unpaid > 0 ? <circle className="is-no" cx="60" cy="60" r="50" pathLength={100} strokeDasharray={`${100 - share - gap} 100`} strokeDashoffset={-(share + gap / 2)} /> : null}
          {paid > 0 ? <circle className="is-yes" cx="60" cy="60" r="50" pathLength={100} strokeDasharray={`${share - gap} 100`} strokeDashoffset={-gap / 2} /> : null}
        </svg>
        <p><b><CountUp value={paid} whenVisible /></b><span>من {total}</span></p>
      </div>
      <ul>
        <li><i className="is-yes"><Check size={20} strokeWidth={3} aria-hidden="true" /></i><b>{paid}</b> خلصو</li>
        <li><i className="is-no"><Clock size={20} strokeWidth={2.5} aria-hidden="true" /></i><b>{unpaid}</b> مازال ما خلصوش</li>
      </ul>
    </InView>
  );
}
