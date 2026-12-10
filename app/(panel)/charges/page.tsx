import { createExpenseCategory } from "@/lib/actions";
import { requireRoles } from "@/lib/auth";
import { listCenterExpenses, listExpenseAudit, listExpenseCategories } from "@/lib/data";
import { formatDay, monthInputValue, parseMonth, todayInCasablanca } from "@/lib/dates";
import { getMessages, localeTag } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { canManageCharges } from "@/lib/roles";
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
  const month = parseMonth(params.mois);
  const mois = monthInputValue(month);
  const manage = canManageCharges(profile.role);

  const [report, categories, audit] = await Promise.all([
    listCenterExpenses(supabase, { month, category: params.categorie, status: params.statut }),
    listExpenseCategories(supabase),
    manage ? listExpenseAudit(supabase) : Promise.resolve([]),
  ]);

  const pdfHref = `/api/reports/charges?mois=${mois}${params.categorie ? `&categorie=${params.categorie}` : ""}${params.statut ? `&statut=${params.statut}` : ""}`;

  return (
    <>
      <ChargesWorkspace
        month={month}
        today={todayInCasablanca()}
        locale={locale}
        manage={manage}
        categories={categories}
        initialRows={report.rows}
        selectedCategory={params.categorie}
        selectedStatus={params.statut}
        initialSettleId={params.regler}
        pdfHref={pdfHref}
      />

      {manage ? (
        <details className="card" style={{ marginTop: 16 }}>
          <summary><strong>{m.charges.categories}</strong></summary>
          <StateForm action={createExpenseCategory} className="form-grid two">
            <label className="field">Code<input name="code" required /></label>
            <label className="field">{locale === "ar" ? "الاسم" : "Nom"}<input name="name" required /></label>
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
