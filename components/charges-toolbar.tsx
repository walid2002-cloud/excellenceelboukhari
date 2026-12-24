"use client";

import { MonthStepper } from "@/components/month-stepper";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { monthInputValue } from "@/lib/dates";

type Category = { id: string; name: string };

export function ChargesToolbar({
  month,
  categories,
  category,
  status,
}: {
  month: string;
  categories: Category[];
  category?: string;
  status?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const mois = monthInputValue(month);

  function push(patch: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    next.delete("ajouter");
    next.delete("regler");
    router.push(`${pathname}?${next.toString()}`);
  }

  return (
    <div className="filter-bar">
      <div className="field">
        <span>الشهر</span>
        <MonthStepper value={mois} onChange={(value) => push({ mois: value, categorie: category ?? "", statut: status ?? "" })} />
      </div>
      <label className="field">
        النوع
        <select
          value={category ?? ""}
          onChange={(event) => push({ mois, categorie: event.target.value, statut: status ?? "" })}
        >
          <option value="">كلشي</option>
          {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="field">
        الحالة
        <select
          value={status ?? ""}
          onChange={(event) => push({ mois, categorie: category ?? "", statut: event.target.value })}
        >
          <option value="">كلشي</option>
          <option value="open">باقي يتخلّص</option>
          <option value="partial">ناقص</option>
          <option value="paid">تخلّص</option>
          <option value="overdue">معطل</option>
        </select>
      </label>
    </div>
  );
}
