"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { RemoveStudentMonthButton } from "@/components/remove-student-month-button";
import { AddMonthButton, type AddMonthEnrollment } from "@/components/add-month-button";

export type BilledRow = {
  studentId: string;
  code: string;
  name: string;
  level: string;
  archived: boolean;
  due: number;
  paid: number;
  canRemove: boolean;
  reason: string | null;
};

export type CandidateRow = {
  studentId: string;
  code: string;
  name: string;
  level: string;
  archived: boolean;
  enrollments: AddMonthEnrollment[];
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function money(value: number) {
  return `${new Intl.NumberFormat("fr-FR").format(value).replace(/ /g, " ")} DH`;
}

/** Vérification d'un mois : retirer ceux qui n'étaient pas là, ajouter ceux qui manquent. */
export function MonthReview({
  month,
  monthLabel,
  billed,
  candidates,
}: {
  month: string;
  monthLabel: string;
  billed: BilledRow[];
  candidates: CandidateRow[];
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"billed" | "add">("billed");
  const q = normalize(query.trim());
  const match = (row: { name: string; code: string; level: string }) =>
    !q || normalize(`${row.name} ${row.code} ${row.level}`).includes(q);
  const billedVisible = useMemo(() => billed.filter(match), [billed, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const candidatesVisible = useMemo(() => candidates.filter(match), [candidates, q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="month-review-bar">
      <div className="month-review-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "billed"} className={tab === "billed" ? "seg-tab active" : "seg-tab"} onClick={() => setTab("billed")}>
          محسوبين ف {monthLabel} <em>{billed.length}</em>
        </button>
        <button type="button" role="tab" aria-selected={tab === "add"} className={tab === "add" ? "seg-tab active" : "seg-tab"} onClick={() => setTab("add")}>
          ما كاينينش ف {monthLabel} <em>{candidates.length}</em>
        </button>
      </div>
      <button type="button" className="btn-blue month-review-add-cta" onClick={() => setTab("add")}>
        <UserPlus size={17} aria-hidden="true" /> زيد تلميذ ل {monthLabel}
      </button>
      </div>

      <label className="month-review-search">
        <Search size={16} aria-hidden="true" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="السمية، الكود ولا المستوى…" />
      </label>

      {tab === "billed" ? (
        <>
          <p className="muted month-review-help">
            التلامذ المحسوبين ف {monthLabel}. إلا ما كانش هاد الشهر، كليكي «مسح».
          </p>
          <ul className="month-review-list">
            {billedVisible.map((row) => (
              <li key={row.studentId} className="month-review-row">
                <div className="month-review-who">
                  <Link href={`/eleves/${row.studentId}`} className="month-review-name">{row.name}</Link>
                  <span className="month-review-meta">
                    <span className="student-id-pill">{row.code}</span> {row.level}
                    {row.archived ? <span className="pill pill-pending">خرج من السنتر</span> : null}
                  </span>
                </div>
                <div className="month-review-money">
                  <strong>{money(row.due)}</strong>
                  <span className={row.paid > 0 ? "month-review-paid" : "muted"}>{row.paid > 0 ? `خلّص ${money(row.paid)}` : "ما خلّص والو"}</span>
                </div>
                <div className="month-review-action">
                  <RemoveStudentMonthButton
                    studentId={row.studentId}
                    name={row.name}
                    month={month}
                    monthLabel={monthLabel}
                    paid={row.paid}
                  />
                </div>
              </li>
            ))}
            {billedVisible.length === 0 ? <li className="muted">ما كاين حتى تلميذ.</li> : null}
          </ul>
        </>
      ) : (
        <>
          <div className="month-review-newcard">
            <div>
              <strong>تلميذ جا ف {monthLabel} وما كاينش هنا؟</strong>
              <span className="muted">
                سجّلو: غيتحسب عليه غير {monthLabel} .
              </span>
            </div>
            <Link className="btn-blue" href={`/eleves/nouveau?date=${month}&seul=1`}>
              <UserPlus size={16} aria-hidden="true" /> سجّل ف {monthLabel}
            </Link>
          </div>
          <p className="muted month-review-help">
            التلامذ اللي ما محسوبينش ف {monthLabel} . إلا كان هاد الشهر، كليكي «زيدو ل {monthLabel} » وختار المواد ديالو.
          </p>
          <ul className="month-review-list">
            {candidatesVisible.map((row) => (
              <li key={row.studentId} className="month-review-row">
                <div className="month-review-who">
                  <Link href={`/eleves/${row.studentId}`} className="month-review-name">{row.name}</Link>
                  <span className="month-review-meta">
                    <span className="student-id-pill">{row.code}</span> {row.level}
                    {row.archived ? <span className="pill pill-pending">خرج من السنتر</span> : null}
                  </span>
                </div>
                <div className="month-review-action month-review-action-wide">
                  <AddMonthButton studentId={row.studentId} month={month} monthLabel={monthLabel} enrollments={row.enrollments} />
                </div>
              </li>
            ))}
            {candidatesVisible.length === 0 ? <li className="muted">ما كاين حتى تلميذ.</li> : null}
          </ul>
          
        </>
      )}
    </>
  );
}
