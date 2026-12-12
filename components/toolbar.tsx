"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { monthInputValue } from "@/lib/dates";
import { MonthStepper } from "@/components/month-stepper";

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
      <div className="field toolbar-month">
        <span>{monthLabel}</span>
        <MonthStepper
          value={monthInputValue(month)}
          label={monthLabel}
          onChange={(value) => {
            const next = new URLSearchParams(params.toString());
            next.set("mois", value);
            router.push(`${pathname}?${next.toString()}`);
          }}
        />
      </div>
      {children}
      {pdfHref ? (
        <a className="btn-ghost toolbar-pdf" href={pdfHref}>{pdfLabel}</a>
      ) : null}
    </div>
  );
}
