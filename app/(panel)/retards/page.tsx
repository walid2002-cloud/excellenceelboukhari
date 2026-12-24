import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getOverdue, type OverdueRow } from "@/lib/data";
import { formatDay, formatMonth, monthInputValue, parseMonth } from "@/lib/dates";
import { formatDh } from "@/lib/format";
import { isStaff } from "@/lib/roles";
import { whatsappLink } from "@/lib/whatsapp";
import { MonthToolbar } from "@/components/toolbar";
import { CountUp } from "@/components/count-up";
import { AlertCircle, CheckCircle2, PhoneCall, Wallet } from "lucide-react";

function OverdueCard({
  row,
  staff,
}: {
  row: OverdueRow;
  staff: boolean;
}) {
  return (
    <div className="person">
      <div style={{ flex: 1 }}>
        {staff ? (
          <Link href={`/eleves/${row.studentId}`}><strong>{row.studentName}</strong></Link>
        ) : (
          <strong>{row.studentName}</strong>
        )}
        <p className="muted">
          {row.planName} · {formatMonth(row.periodMonth)} · خاصو يخلّص {formatDay(row.dueDate)}
        </p>
        <p className="muted">
          معطل هادي <strong>{row.daysLate} يوم</strong>
          {staff && row.phone ? ` · Parent ${row.phone}` : ""}
          {staff && row.studentPhone && row.studentPhone !== row.phone ? ` · التلميذ ${row.studentPhone}` : ""}
        </p>
      </div>
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ textAlign: "right" }}>
          <span className={`badge ${row.needsCall ? "badge-overdue" : "badge-partial"}`}>
            {row.levelCode || "—"}
          </span>
          <p className="money">{formatDh(row.remaining)}</p>
        </div>
        {staff ? (
          <div className="row" style={{ gap: 8 }}>
            {row.phone ? (
              <a className="btn-rose" href={`tel:${row.phone.replace(/\s+/g, "")}`}>
                عيّط{row.studentPhone && row.studentPhone !== row.phone ? " parent" : ""}
              </a>
            ) : null}
            {row.studentPhone && row.studentPhone !== row.phone ? (
              <a className="btn-ghost" href={`tel:${row.studentPhone.replace(/\s+/g, "")}`}>
                عيّط للتلميذ
              </a>
            ) : null}
            {row.phone ? (
              <a
                className="btn-blue"
                target="_blank"
                rel="noopener noreferrer"
                href={whatsappLink(
                  row.phone,
                  `السلام، معاكم Excellence Elboukhari. كنفكروكم بالخلاص ديال ${formatMonth(row.periodMonth)} ديال ${row.studentName}: ${formatDh(row.remaining)}. مرحبا بكم فالسنتر. شكرا 🙏`,
                ) ?? undefined}
                aria-disabled={!whatsappLink(row.phone, "") ? true : undefined}
              >
                واتساب
              </a>
            ) : null}
            <Link
              className={row.needsCall ? "btn-ghost" : "btn-rose"}
              href={`/paiements?nouveau=1&eleve=${row.studentId}&echeance=${row.installmentId}`}
            >
              خلّص
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default async function OverduePage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase, profile } = await requireUser();
  const raw = (await searchParams).mois;
  const month = raw ? parseMonth(raw) : "all";
  const report = await getOverdue(supabase, month, profile.role);
  const period = month === "all" ? "كاع اللي ما خلصوش" : formatMonth(month);
  const exportMonth = month === "all" ? "tous" : monthInputValue(month);
  const displayMonth = month === "all" ? parseMonth(undefined) : month;
  const staff = isStaff(profile.role);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">الفلوس</p>
          <h1>اللي ما خلصوش</h1>
          <p className="lead">
            {period} · من يوم واحد · نعيطو من بعد {report.callAfterDays} أيام
          </p>
        </div>
      </div>
      <MonthToolbar
        month={displayMonth}
        pdfHref={`/api/reports/retards?mois=${exportMonth}`}
        pdfLabel="هبّط PDF"
      >
        <a className="btn-ghost" href="/retards">شوف كلشي</a>
      </MonthToolbar>

      <section className="today-strip retard-strip">
        <div className={report.toCall.length > 0 ? "today-card today-danger" : "today-card"}>
          <span className="today-icon" aria-hidden="true"><PhoneCall size={18} /></span>
          <span className="today-text">
            <span className="today-label">خاصنا نعيطو ليهم</span>
            <strong><CountUp value={report.toCall.length} /></strong>
            <span className="today-sub">كثر من {report.callAfterDays} أيام</span>
          </span>
        </div>
        <div className={report.followUp.length > 0 ? "today-card today-warn" : "today-card"}>
          <span className="today-icon" aria-hidden="true"><AlertCircle size={18} /></span>
          <span className="today-text">
            <span className="today-label">اللي تعطلو شوية</span>
            <strong><CountUp value={report.followUp.length} /></strong>
            <span className="today-sub">من يوم حتى ل {report.callAfterDays} أيام</span>
          </span>
        </div>
        <div className={report.totalRemaining > 0 ? "today-card today-warn" : "today-card today-ok"}>
          <span className="today-icon" aria-hidden="true"><Wallet size={18} /></span>
          <span className="today-text">
            <span className="today-label">باقي يتخلّص</span>
            <strong><CountUp value={report.totalRemaining} /> درهم</strong>
            <span className="today-sub">{period}</span>
          </span>
        </div>
      </section>

      {report.rows.length === 0 ? (
        <section className="empty-hero">
          <span className="empty-hero-icon" aria-hidden="true"><CheckCircle2 size={44} /></span>
          <h2>كلشي خلّص</h2>
          <p className="muted">كاع التلامذ خلصو{month === "all" ? "" : ` pour ${formatMonth(month)}`}. ما كاين حتى واحد نعيطو ليه.</p>
        </section>
      ) : (
        <>
          {report.toCall.length > 0 ? (
            <section className="retard-section is-danger">
              <div className="retard-section-head">
                <h2>خاصنا نعيطو ليهم <span className="retard-count">{report.toCall.length}</span></h2>
                <p className="muted">كثر من {report.callAfterDays} أيام: يقدرو يخرجو من السنتر. عيّط باش تعرف علاش.</p>
              </div>
              <div className="list" style={{ margin: 0 }}>
                {report.toCall.map((row) => (
                  <OverdueCard key={row.installmentId} row={row} staff={staff} />
                ))}
              </div>
            </section>
          ) : null}
          {report.followUp.length > 0 ? (
            <section className="retard-section is-warn">
              <div className="retard-section-head">
                <h2>اللي تعطلو شوية <span className="retard-count">{report.followUp.length}</span></h2>
                <p className="muted">معطلين من 1 حتى {report.callAfterDays} أيام: ميساج فالواتساب غالبا كافي.</p>
              </div>
              <div className="list" style={{ margin: 0 }}>
                {report.followUp.map((row) => (
                  <OverdueCard key={row.installmentId} row={row} staff={staff} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </>
  );
}
