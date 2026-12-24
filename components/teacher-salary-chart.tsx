import Link from "next/link";
import { CountUp } from "@/components/count-up";
import { InView } from "@/components/in-view";
import type { TeacherSalaries } from "@/lib/domain/teacher-salaries";

const initials = (name: string) =>
  name.replace(/^prof\s+/i, "").split(/\s+/).slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();

/** Diagramme des salaires versés, un prof par ligne, du plus élevé au plus bas. */
export function TeacherSalaryChart({
  salaries,
  total,
  labels,
}: {
  salaries: TeacherSalaries;
  total: number;
  labels: { title: string; hint: string; none: string; unassigned: string };
}) {
  const paid = salaries.rows.filter((row) => row.amount > 0);
  const unpaid = salaries.rows.filter((row) => row.amount === 0);
  const max = Math.max(...paid.map((row) => row.amount), salaries.unassigned, 1);
  const bar = (amount: number) => (
    <span className="tsc-track" aria-hidden="true"><span style={{ width: `${Math.max(3, (amount / max) * 100)}%` }} /></span>
  );

  return (
    <InView className="kpi-card tsc">
      <div className="tsc-head">
        <div>
          <h3 className="kpi-label">{labels.title}</h3>
          <p className="kpi-foot">{labels.hint}</p>
        </div>
        <p className="kpi-value"><bdi><CountUp value={total} duration={1400} whenVisible /> <small>درهم</small></bdi></p>
      </div>
      <ul className="tsc-list">
        {paid.map((row, index) => (
          <li key={row.id} style={{ "--i": index } as React.CSSProperties}>
            <Link href={`/professeurs/${row.id}`} className="tsc-row">
              <span className="tsc-avatar" aria-hidden="true">{initials(row.name)}</span>
              <span className="tsc-name">{row.name}</span>
              <strong className="tsc-amount"><bdi><CountUp value={row.amount} duration={1100 + index * 120} whenVisible /> درهم</bdi></strong>
              {bar(row.amount)}
            </Link>
          </li>
        ))}
        {salaries.unassigned > 0 ? (
          <li style={{ "--i": paid.length } as React.CSSProperties}>
            <Link href="/charges" className="tsc-row">
              <span className="tsc-avatar" aria-hidden="true">?</span>
              <span className="tsc-name">{labels.unassigned}</span>
              <strong className="tsc-amount"><bdi><CountUp value={salaries.unassigned} whenVisible /> درهم</bdi></strong>
              {bar(salaries.unassigned)}
            </Link>
          </li>
        ) : null}
      </ul>
      {unpaid.length > 0 ? (
        <p className="tsc-none"><strong>{labels.none}</strong> {unpaid.map((row) => row.name).join(" · ")}</p>
      ) : null}
    </InView>
  );
}
