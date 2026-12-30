import { pageMonth } from "@/lib/billing-months";
import { createExpenseCategory } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { listCenterExpenses, listExpenseAudit, listExpenseCategories } from "@/lib/data";
import { formatDay, monthInputValue, todayInCasablanca } from "@/lib/dates";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { canManageCharges } from "@/lib/roles";
import { expenseLabel } from "@/lib/format";
import { Rows } from "@/components/simple-charts";
import { ChargesWorkspace } from "@/components/charges-workspace";
import { StateForm, Submit } from "@/components/ui";

export default async function ChargesPage({
  searchParams,
}: {
  searchParams: Promise<{ mois?: string; categorie?: string; statut?: string; regler?: string }>;
}) {
  const [{ supabase, profile }, locale] = await Promise.all([
    requireRoles(["admin", "associate"]),
    getLocale(),
  ]);
  const m = getMessages(locale);
  const tag = localeTag(locale);
  const params = await searchParams;
  const month = await pageMonth(params.mois);
  const mois = monthInputValue(month);
  const manage = canManageCharges(profile.role);

  const [report, storedCategories, audit] = await Promise.all([
    listCenterExpenses(supabase, { month, category: params.categorie, status: params.statut }),
    listExpenseCategories(supabase),
    manage ? listExpenseAudit(supabase) : Promise.resolve([]),
  ]);

  const categories = storedCategories.map((category) => ({ ...category, name: expenseLabel(category.code, category.name) }));
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const rows = report.rows.map((row) => ({ ...row, categoryName: names.get(row.categoryId) ?? row.categoryName }));
  const totals = new Map<string, number>();
  for (const row of rows) if (!row.voided) totals.set(row.categoryName, (totals.get(row.categoryName) ?? 0) + row.amountDue);
  const bars = [...totals].map(([label, value]) => ({ key: label, label, value })).filter((bar) => bar.value > 0).sort((a, b) => b.value - a.value);

  const pdfHref = `/api/reports/charges?mois=${mois}${params.categorie ? `&categorie=${params.categorie}` : ""}${params.statut ? `&statut=${params.statut}` : ""}`;

  return (
    <>
      <ChargesWorkspace
        month={month}
        today={todayInCasablanca()}
        locale={locale}
        manage={manage}
        categories={categories}
        initialRows={rows}
        selectedCategory={params.categorie}
        selectedStatus={params.statut}
        initialSettleId={params.regler}
        pdfHref={pdfHref}
      />

      {bars.length > 1 ? (
        <section className="card sc-card" aria-labelledby="c-where">
          <h2 id="c-where">فين مشاو الفلوس</h2>
          <p>كثر حاجة صرفنا عليها: <strong><bdi>{bars[0].label}</bdi></strong></p>
          <Rows bars={bars} />
        </section>
      ) : null}

      {manage ? (
        <details className="card" style={{ marginTop: 16 }}>
          <summary><strong>{m.charges.categories}</strong></summary>
          <StateForm action={createExpenseCategory} className="form-grid two">
            <label className="field">الكود<input name="code" required /></label>
            <label className="field">{"الاسم"}<input name="name" required /></label>
            <Submit variant="btn-ghost">{m.common.add}</Submit>
          </StateForm>
          <p className="muted">{categories.map((category) => category.name).join(" · ")}</p>
          {audit.slice(0, 8).map((entry) => (
            <p key={entry.id} className="muted">{formatDay(entry.created_at.slice(0, 10), tag)} · {entry.action}</p>
          ))}
        </details>
      ) : null}
    </>
  );
}
