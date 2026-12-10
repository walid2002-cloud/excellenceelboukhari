"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { monthInputValue } from "@/lib/dates";

export function MonthToolbar({
  month,
  pdfHref,
  pdfLabel = "Exporter PDF",
  monthLabel = "Mois",
  children,
  compact = false,
}: {
  month: string;
  pdfHref?: string;
  pdfLabel?: string;
  monthLabel?: string;
  children?: React.ReactNode;
  compact?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <div className={compact ? "toolbar toolbar-compact" : "toolbar"}>
      <label className="field toolbar-month">
        {monthLabel}
        <input
          type="month"
          value={monthInputValue(month)}
          onChange={(event) => {
            const next = new URLSearchParams(params.toString());
            next.set("mois", event.target.value);
            router.push(`${pathname}?${next.toString()}`);
          }}
        />
      </label>
      {children}
      {pdfHref ? (
        <a className="btn-ghost toolbar-pdf" href={pdfHref}>{pdfLabel}</a>
      ) : null}
    </div>
  );
}
