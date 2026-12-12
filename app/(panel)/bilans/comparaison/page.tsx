import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getMonthlyStatement } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth, shiftMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";

type Figures = {
  collected: number;
  teacherPaid: number;
  chargesPaid: number;
  cashBalance: number;
  overdue: number;
  activeStudents: number;
};

function figuresOf(statement: Awaited<ReturnType<typeof getMonthlyStatement>>): Figures {
  return {
    collected: statement.cash.collected,
    teacherPaid: statement.cash.teacherPaid,
    chargesPaid: statement.cash.chargesPaid,
    cashBalance: statement.cash.cashBalance,
    overdue: statement.overdue.totalRemaining,
    activeStudents: statement.dashboard.activeStudents,
  };
}

function delta(a: number, b: number, money = true) {
  const diff = b - a;
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  const value = money ? formatDh(Math.abs(diff)) : String(Math.abs(diff));
  return `${sign}${value}`;
}

export default async function MonthComparisonPage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; b?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "associate"]);
  const params = await searchParams;
  const monthB = parseMonth(params.b);
  const monthA = params.a ? parseMonth(params.a) : shiftMonth(monthB, -1);

  const [statementA, statementB] = await Promise.all([
    getMonthlyStatement(supabase, monthA, profile.role),
    getMonthlyStatement(supabase, monthB, profile.role),
  ]);
  const a = figuresOf(statementA);
  const b = figuresOf(statementB);

  const rows: { label: string; key: keyof Figures; money: boolean; higherIsGood: boolean }[] = [
    { label: "Encaissements", key: "collected", money: true, higherIsGood: true },
    { label: "Salaires versés", key: "teacherPaid", money: true, higherIsGood: false },
    { label: "Charges payées", key: "chargesPaid", money: true, higherIsGood: false },
    { label: "Solde de trésorerie", key: "cashBalance", money: true, higherIsGood: true },
    { label: "Impayés élèves", key: "overdue", money: true, higherIsGood: false },
    { label: "Élèves actifs", key: "activeStudents", money: false, higherIsGood: true },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Finances</p>
          <h1>Comparaison des mois</h1>
          <p className="lead">
            {formatMonth(monthA)} comparé à {formatMonth(monthB)}
          </p>
        </div>
        <Link className="btn-ghost" href="/bilans">
          Retour au bilan
        </Link>
      </div>

      <form className="card compare-form" method="get">
        <label className="field">
          Mois de référence
          <input type="month" name="a" defaultValue={monthInputValue(monthA)} />
        </label>
        <label className="field">
          Mois à comparer
          <input type="month" name="b" defaultValue={monthInputValue(monthB)} />
        </label>
        <button className="btn-blue" type="submit">
          Comparer
        </button>
      </form>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="table-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th>Indicateur</th>
                <th className="num">{formatMonth(monthA)}</th>
                <th className="num">{formatMonth(monthB)}</th>
                <th className="num">Écart</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const diff = b[row.key] - a[row.key];
                const good = row.higherIsGood ? diff >= 0 : diff <= 0;
                return (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className="num">{row.money ? formatDh(a[row.key]) : a[row.key]}</td>
                    <td className="num">{row.money ? formatDh(b[row.key]) : b[row.key]}</td>
                    <td className={diff === 0 ? "num" : good ? "num compare-good" : "num compare-bad"}>
                      {diff === 0 ? "—" : delta(a[row.key], b[row.key], row.money)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginTop: 10 }}>
          Écart = mois comparé − mois de référence. Vert = dans le bon sens, rouge = à surveiller.
        </p>
      </section>
    </>
  );
}
