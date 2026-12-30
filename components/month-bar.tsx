"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertCircle, Play } from "lucide-react";
import { startMonth } from "@/lib/actions";
import { studentsInDarija } from "@/lib/domain/simple-overview";
import { formatMonth, monthInputValue, shiftMonth } from "@/lib/dates";

/** Pages où tout suit le mois choisi en haut. */
const PAGES = ["/", "/eleves", "/paiements", "/retards", "/partis"];
export const followsMonth = (path: string) => PAGES.includes(path) || path.startsWith("/eleves/niveaux/") || path === "/eleves/nouveau";
const monthOnly = (month: string) => formatMonth(month).replace(/[\s\d٠-٩]+$/u, "");

/** Les mois en haut de page : on clique et toute la page passe à ce mois. L'administrateur commence le suivant. */
export function MonthBar({ working, next, months, admin, review }: { working: string; next: string | null; months: string[]; admin: boolean; review: number }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!followsMonth(pathname)) return null;
  const chosen = params.get("mois") ? `${params.get("mois")!.slice(0, 7)}-01` : working;
  const list = months.filter((month) => month <= working);
  if (!list.includes(chosen)) list.push(chosen);
  const href = (month: string) => {
    const query = new URLSearchParams(params.toString());
    for (const key of ["recu", "avis", "supprime"]) query.delete(key);
    if (month === working) query.delete("mois"); else query.set("mois", monthInputValue(month));
    const text = query.toString();
    return text ? `${pathname}?${text}` : pathname;
  };
  const begin = () => start(async () => {
    setError("");
    const result = await startMonth(next!).catch(() => ({ error: "الكونيكسيون تقطعات. عاود." }));
    if (result.error) return setError(result.error);
    setAsking(false);
    try { sessionStorage.removeItem("ee:overdue-counts"); } catch { /* stockage indisponible */ }
    window.dispatchEvent(new Event("ee:data-changed"));
    router.push(pathname);
    router.refresh();
  });
  return (
    <section className="mb" aria-label="الشهر">
      <nav className="mb-list">
        {list.sort().map((month) => (
          <Link key={month} href={href(month)} className={month === chosen ? "mb-month is-on" : "mb-month"} aria-current={month === chosen ? "true" : undefined}>
            <b>{Number(month.slice(5, 7))}</b><span>{monthOnly(month)}</span>
          </Link>
        ))}
        {admin && next && !asking ? (
          <button type="button" className="mb-start" onClick={() => setAsking(true)}>
            <Play size={20} aria-hidden="true" /> بدا شهر {Number(next.slice(5, 7))} · {monthOnly(next)}
          </button>
        ) : null}
      </nav>
      {asking && next ? (
        <div className="mb-ask" role="alertdialog" aria-label={`بدا ${formatMonth(next)}`}>
          <p><strong>نبداو {formatMonth(next)}؟</strong> غيبدا من الزيرو: كاع التلامذ غيبانو ما خلصوش، واللي خلّص شهر {Number(next.slice(5, 7))} من قبل يبقى مخلّص. شهر {Number(shiftMonth(next, -1).slice(5, 7))} كيبقى كيف ما هو.</p>
          <button type="button" className="mb-yes" onClick={begin} disabled={pending}>{pending ? "كنبداو…" : `آه، بدا شهر ${Number(next.slice(5, 7))}`}</button>
          <button type="button" className="btn-ghost" onClick={() => setAsking(false)} disabled={pending}>لا، ماشي دابا</button>
        </div>
      ) : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {admin && review > 0 ? (
        <Link href="/eleves/argent-mois" className="mb-review">
          <AlertCircle size={22} aria-hidden="true" />
          <span><strong>{studentsInDarija(review)} دخلو فآخر الشهر.</strong> شوف فلوسهم على شمن شهر وأكّد.</span>
        </Link>
      ) : null}
    </section>
  );
}
