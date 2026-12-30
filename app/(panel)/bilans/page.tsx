import { pageMonth } from "@/lib/billing-months";
import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getCollectionsSeries, getMonthlyStatement, getSalaryCharges, listCenterExpenses } from "@/lib/data";
import { formatMonth, monthInputValue } from "@/lib/dates";
import { SALARY_CATEGORY_CODE } from "@/lib/domain/caisse";
import { formatDh, policyLabel } from "@/lib/format";
import { CollectionsChart } from "@/components/collections-chart";
import { MonthToolbar } from "@/components/toolbar";
import { MoneyBreakdown } from "@/components/money-breakdown";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireRoles(["admin", "associate"]);
  const month = (await pageMonth((await searchParams).mois));
  const [statement, series, expenses, salaryCharges] = await Promise.all([
    getMonthlyStatement(supabase, month, profile.role),
    getCollectionsSeries(supabase, 12, month),
    listCenterExpenses(supabase, { month }).catch(() => null),
    getSalaryCharges(supabase, month),
  ]);
  const chargeLines = new Map<string, number>();
  for (const row of expenses?.rows ?? []) {
    if (row.categoryCode === SALARY_CATEGORY_CODE) continue; // déjà dans la paie des profs
    const label = row.label?.trim() || row.categoryName || "حاجة أخرى";
    chargeLines.set(label, (chargeLines.get(label) ?? 0) + row.amountDue);
  }
  const payroll = statement.payroll;
  // Versements + salaires saisis dans les charges, comme sur la page des salaires.
  const teachers = (payroll?.teachers ?? []).map((teacher) => {
    const given = teacher.paid + (salaryCharges.byTeacher.get(teacher.id) ?? 0);
    return { ...teacher, given, left: Math.max(0, teacher.payable - given) };
  }).sort((a, b) => b.calculated - a.calculated);
  const salariesGiven = teachers.reduce((sum, teacher) => sum + teacher.given, 0);
  const salariesLeft = teachers.reduce((sum, teacher) => sum + teacher.left, 0);
  const cash = statement.cash;
  const mois = monthInputValue(month);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">الفلوس</p>
          <h1>الحصيلة</h1>
          <p className="lead">{formatMonth(month)} · باقي فالصندوق {formatDh(cash.cashBalance)}</p>
        </div>
      </div>
      <MonthToolbar month={month} pdfHref={`/api/reports/bilan?mois=${mois}`} pdfLabel="هبّط الحصيلة">
        <Link className="btn-ghost" href="/bilans/comparaison">قارن جوج شهورة</Link>
      </MonthToolbar>

      <MoneyBreakdown
        monthLabel={formatMonth(month)}
        collected={cash.collected}
        salaries={(payroll?.totals.calculated ?? 0) + salaryCharges.unassigned}
        charges={[...chargeLines.entries()].map(([label, amount]) => ({ label, amount }))}
        cashBalance={cash.cashBalance}
      />

      <CollectionsChart series={series} focusMonth={month} />

      <h2 className="tariff-section-title" style={{ marginTop: 18 }}>جايين</h2>
      <section className="today-strip">
        <div className={statement.overdue.totalRemaining > 0 ? "today-card today-warn" : "today-card today-ok"}>
          <span className="today-text">
            <span className="today-label">اللي باقي عند التلامذ</span>
            <strong>{formatDh(statement.overdue.totalRemaining)}</strong>
            <span className="today-sub">باقي يتخلّص</span>
          </span>
        </div>
        <div className="today-card">
          <span className="today-text">
            <span className="today-label">الخلصات اللي باقا تتعطى</span>
            <strong>{formatDh(salariesLeft)}</strong>
            <span className="today-sub">تعطى {formatDh(salariesGiven)}</span>
          </span>
        </div>
        <div className="today-card">
          <span className="today-text">
            <span className="today-label">المصاريف اللي باقا تتخلّص</span>
            <strong>{formatDh(cash.chargesRemaining)}</strong>
            <span className="today-sub">تخلّص {formatDh(cash.chargesPaid)}</span>
          </span>
        </div>
        <div className="today-card">
          <span className="today-text">
            <span className="today-label">التلامذ اللي كيقراو</span>
            <strong>{statement.dashboard.activeStudents}</strong>
            <span className="today-sub">هاد الشهر</span>
          </span>
        </div>
      </section>

      {payroll ? (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="lrd-head">
            <h2>خلصة الأساتذة</h2>
            <span className="muted">{policyLabel(payroll.policy)}</span>
          </div>
          <p className="muted" style={{ margin: "0 0 12px" }}>
            محسوب {formatDh(payroll.totals.calculated)} · خاصو يتخلّص {formatDh(payroll.totals.payable)} · تعطى {formatDh(salariesGiven)}
          </p>
          <ul className="share-list">
            {teachers
              .map((teacher) => {
                const ratio = teacher.calculated > 0 ? Math.min(100, Math.round((teacher.given / teacher.calculated) * 100)) : 0;
                return (
                  <li key={teacher.id} className="share-row">
                    <span className="share-name">{teacher.name}</span>
                    <span className="share-bar" aria-hidden="true"><span style={{ width: `${ratio}%` }} /></span>
                    <span className="share-figures">
                      <strong>{formatDh(teacher.calculated)}</strong>
                      <span className={teacher.left > 0 ? "share-rest is-warn" : "share-rest is-ok"}>
                        {teacher.left > 0 ? `باقي ${formatDh(teacher.left)}` : "تعطى كلشي"}
                      </span>
                    </span>
                  </li>
                );
              })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
