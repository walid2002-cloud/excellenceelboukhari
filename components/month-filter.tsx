"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { monthInputValue } from "@/lib/dates";

export function MonthFilter({ month, all = false }: { month: string; all?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  if (all) {
    const value = params.get("mois") ?? "";
    return (
      <label className="field">
        الشهر
        <select
          value={value}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            if (event.target.value) next.set("mois", event.target.value);
            else next.delete("mois");
            router.push(`${pathname}?${next.toString()}`);
          }}
        >
          <option value="">كاع اللي ما خلصوش</option>
          <option value={monthInputValue(month)}>{monthInputValue(month)}</option>
        </select>
      </label>
    );
  }
  return (
    <label className="field">
      الشهر
      <input
        type="month"
        value={monthInputValue(month)}
        onChange={(event) => {
          const next = new URLSearchParams(params);
          next.set("mois", event.target.value);
          router.push(`${pathname}?${next.toString()}`);
        }}
      />
    </label>
  );
}
