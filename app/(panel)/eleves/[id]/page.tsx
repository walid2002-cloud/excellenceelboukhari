import Link from "next/link";
import { notFound } from "next/navigation";
import { Gift, Phone, Receipt, History } from "lucide-react";
import { requireRoles } from "@/lib/auth";
import { getPlans, getSettings, getStudent, listLevelGroups } from "@/lib/data";
import { currentMonth, formatDay, formatMonth, todayInCasablanca } from "@/lib/dates";
import { getWorkingMonth, monthChoices, pageMonth } from "@/lib/billing-months";
import { NextDueDate, PaidMonths } from "@/components/next-due";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { StudentActionsMenu } from "@/components/student-actions-menu";
import { formatDh, methodLabel, studentCode } from "@/lib/format";
import { resolveSubjectPricing, type PricingPlan } from "@/lib/domain/pricing";
import { StudentAvatarUpload } from "@/components/student-avatar-upload";
import { StudentEditForm } from "@/components/student-edit-form";
import { RemoveMonthButton } from "@/components/remove-month-button";
import { QuickPay } from "@/components/quick-pay-months";
import { StudentSubjectsCard } from "@/components/student-subjects-card";
import { StudentSlotCard } from "@/components/slot-picker";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import { slotById, slotsFor } from "@/lib/domain/class-slots";
import type { LevelGroupOption } from "@/components/subject-change-modal";

const GROUP_LABEL: Record<string, string> = {
  "3AC": "الثالثة إعدادي",
  TCS: "الجذع المشترك",
  "1BAC": "الأولى باك",
  "2BAC": "الثانية باك",
};

function phoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  if (cleaned.startsWith("+")) return `tel:${cleaned}`;
  if (cleaned.startsWith("0") && cleaned.length === 10) return `tel:+212${cleaned.slice(1)}`;
  return `tel:${cleaned}`;
}

export default async function StudentFilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ modifier?: string; mois?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [asked, working] = await Promise.all([pageMonth(query.mois), getWorkingMonth()]);
  let currMonth = asked;
  let student = await getStudent(supabase, id, currMonth);
  if (!student) notFound();
  // Il commence plus tard : sa fiche s'ouvre sur son premier mois.
  const starts = student.bills[0]?.month;
  if (!query.mois && starts && starts > currMonth) {
    currMonth = starts;
    student = (await getStudent(supabase, id, currMonth)) ?? student;
  }

  const editing = query.modifier === "1";
  const canEdit = profile.role === "admin" || profile.role === "secretary";
  const canSeeMoney = profile.role === "admin" || profile.role === "secretary";
  const canDelete = profile.role === "admin" && student.status !== "archived";
  const studentLabels = canDelete ? getMessages(await getLocale()).studentFile : null;
  // Changer les matières : à partir du mois ouvert, jamais avant le mois du calendrier ni son premier mois.
  const subjectMonth = [working, currentMonth(), starts ?? ""].sort().at(-1)!;
  const choices = monthChoices(working);
  const { due_day: dueDay } = await getSettings(supabase);
  const levelLabel = GROUP_LABEL[student.level.code] ?? student.level.name;

  const [plans, levelGroupsRaw] = await Promise.all([
    getPlans(supabase, student.level.id),
    listLevelGroups(supabase, student.level.id),
  ]);

  const levelPlans: PricingPlan[] = plans
    .filter((p) => p.active)
    .map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      price: p.price_dh,
      subjects: p.subjects,
    }));

  const levelGroups: LevelGroupOption[] = levelGroupsRaw.map((g) => ({
    id: g.id,
    name: g.name,
    subjectId: g.subject.id,
    subjectName: g.subject.name,
    teacherName: g.teacher?.full_name ?? "الأستاذ ما تحددش",
  }));

  const currentSubjectIds = [
    ...new Set(student.formula.flatMap((f) => f.subjectDetails.map((s) => s.id))),
  ];
  const slots = student.status === "active" ? slotsFor(student.level.code, student.freeSubject ? [student.freeSubject] : student.formula.flatMap((f) => f.subjectDetails.map((s) => s.code))) : [];
  const currentSlot = student.courses.find((course) => slotById(course.groupId))?.groupId ?? null;
  const catalogTotal = student.formula.reduce((sum, f) => sum + f.planPrice, 0);
  const monthlyDue = student.formula.reduce((sum, f) => sum + f.amount, 0);
  const currentReductionDh = Math.max(0, catalogTotal - monthlyDue);

  const resolvedPricing = resolveSubjectPricing({
    levelPlans,
    subjectIds: currentSubjectIds,
    reductionDh: currentReductionDh,
  });

  const currentMonthSummary = student.monthTotals[currMonth] ?? {
    due: monthlyDue,
    paid: 0,
    remaining: monthlyDue,
    overpayment: 0,
    discount: 0,
  };
  const isMonthPaid = currentMonthSummary.remaining <= 0 && currentMonthSummary.due > 0;
  const lastPayment = student.payments.find((payment) => !payment.voided) ?? null;

  if (editing && canEdit) {
    return (
      <div className="sf-page">
        <div className="sf-top-nav">
          <Link className="sf-back-link" href={`/eleves/${student.id}`}>
            → رجع للتلميذ
          </Link>
        </div>
        <StudentEditForm
          student={student}
          levelLabel={levelLabel}
          currentMonth={currMonth}
          subjectMonth={subjectMonth}
          currentMonthSummary={currentMonthSummary}
          lastPayment={lastPayment}
          levelPlans={levelPlans}
          levelGroups={levelGroups}
          futureChanges={student.futureChanges}
          canSeeMoney={canSeeMoney}
        />
      </div>
    );
  }

  const firstMonth = Object.keys(student.monthTotals).sort()[0];
  const historyMonths = Object.entries(student.monthTotals)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 8);

  return (
    <div className="sf-page">
      <div className="sf-top-nav">
        <Link className="sf-back-link" href={`/eleves/niveaux/${student.level.id}`}>
          → رجع للكروب
        </Link>
      </div>

      {/* 1. Compact Identity Block (Photo + Nom / Prénom / Téléphone + Single Level + Modifier) */}
      <section className="sf-card sf-header-card sf-identity-card">
        <div className="sf-edit-header-row">
          <div className="sf-edit-avatar-col">
            <StudentAvatarUpload
              studentId={student.id}
              firstName={student.firstName}
              lastName={student.lastName}
              hasPhoto={student.hasPhoto}
              photoPath={student.photoPath}
              canEdit={canEdit}
              canDeletePhoto={profile.role === "admin"}
            />
          </div>

          <div className="sf-edit-fields-col">
            <div className="sf-edit-title-row">
              <h1 className="sf-name">
                {student.lastName} {student.firstName}
              </h1>
              <span className="sf-level-pill">
                <span
                  className="sf-level-dot"
                  style={{ background: student.level.color }}
                  aria-hidden="true"
                />
                {levelLabel}
              </span>
            </div>

            <dl className="sf-id-fields">
              <div className="sf-id-field">
                <dt>ID</dt>
                <dd><span className="student-id-pill">{studentCode(student.id, student.level.code)}</span></dd>
              </div>
              <div className="sf-id-field">
                <dt>السمية العائلية</dt>
                <dd>{student.lastName}</dd>
              </div>
              <div className="sf-id-field">
                <dt>السمية</dt>
                <dd>{student.firstName}</dd>
              </div>
              <div className="sf-id-field">
                <dt>نمرة الوالدين</dt>
                <dd>
                  {student.parentPhone ? (
                    <a className="sf-phone-link" href={phoneHref(student.parentPhone)}>
                      <Phone size={14} aria-hidden="true" />
                      <span><bdi dir="ltr">{student.parentPhone}</bdi></span>
                    </a>
                  ) : canEdit ? (
                    <Link
                      className="sf-add-phone-link"
                      href={`/eleves/${student.id}?modifier=1#telephone`}
                    >
                      <Phone size={14} aria-hidden="true" />
                      <span>زيد نمرة</span>
                    </Link>
                  ) : (
                    <span className="sf-meta-muted">—</span>
                  )}
                </dd>
              </div>
              <div className="sf-id-field">
                <dt>نمرة التلميذ</dt>
                <dd>
                  {student.studentPhone ? (
                    <a className="sf-phone-link" href={phoneHref(student.studentPhone)}>
                      <Phone size={14} aria-hidden="true" />
                      <span><bdi dir="ltr">{student.studentPhone}</bdi></span>
                    </a>
                  ) : (
                    <span className="sf-meta-muted">— (التلميذ يقدر يزيدها من فضاء التلاميذ)</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {canEdit ? (
            <div className="sf-header-actions sf-view-actions">
              <Link className="sf-btn-secondary" href={`/eleves/${student.id}?modifier=1`}>
                بدّل
              </Link>
              {studentLabels ? (
                <StudentActionsMenu
                  studentId={student.id}
                  name={`${student.lastName} ${student.firstName}`}
                  hasPayments={student.payments.length > 0}
                  today={todayInCasablanca()}
                  labels={studentLabels}
                  trigger="button"
                />
              ) : null}
            </div>
          ) : null}
        </div>

        <details className="sf-edit-more">
          <summary className="sf-more-summary">شوف كثر</summary>
          <dl className="sf-more-dl">
            <div>
              <dt>الوالدين</dt>
              <dd>{student.parentName || "ما مكتوبش"}</dd>
            </div>
            <div>
              <dt>الحالة</dt>
              <dd>{student.status === "archived" ? "خرج من Centre" : "كيقرا"}</dd>
            </div>
            <div className="sf-more-notes">
              <dt>ملاحظة</dt>
              <dd>{student.notes || "ما كاين والو"}</dd>
            </div>
          </dl>
        </details>
      </section>

      {/* 2. Two-column grid: Subjects (main ~2/3) + Payment of the Month (right ~1/3) */}
      <div className="sf-grid">
        <div className="sf-main-col">
          {slots.length > 0 ? <StudentSlotCard key={currentSlot} studentId={student.id} slots={slots} current={currentSlot} /> : null}
          <StudentSubjectsCard
            student={student}
            currentMonth={subjectMonth}
            levelPlans={levelPlans}
            levelGroups={levelGroups}
            futureChanges={student.futureChanges}
            canEdit={canEdit}
            canSeeMoney={canSeeMoney}
            allowTeacherSwitch={false}
          />
        </div>

        {canSeeMoney && student.freeSubject ? (
          <aside className="sf-side-col">
            <section className="sf-card sf-free">
              <Gift size={34} aria-hidden="true" />
              <h2>Gratuit</h2>
              <p>كيقرا {SUBJECT_NAMES[student.freeSubject] ?? student.freeSubject} فابور. ما خاصو يخلّص والو.</p>
            </section>
          </aside>
        ) : canSeeMoney ? (
          <aside className="sf-side-col">
            <section className="sf-card sf-payment-card">
              <div className="sf-payment-head">
                <div>
                  <h2>خلاص الشهر</h2>
                  <p className="sf-payment-month">{formatMonth(currMonth)}</p>
                </div>
                <span
                  className={
                    isMonthPaid ? "sf-status-pill sf-status-paid" : "sf-status-pill sf-status-due"
                  }
                >
                  {isMonthPaid ? "خلّص" : "ما خلّصش"}
                </span>
              </div>

              {resolvedPricing?.isPack ? (
                <div className="sf-pack-summary-line">
                  <span>{resolvedPricing.packName}</span>
                  <strong className="money">{formatDh(monthlyDue)} فالشهر</strong>
                </div>
              ) : null}

              <dl className="sf-money-rows">
                <div className="sf-money-row">
                  <dt>{isMonthPaid ? "شحال خلّص" : "خاصو يخلّص"}</dt>
                  <dd className={isMonthPaid ? "money sf-money-paid" : "money sf-money-remaining"}>
                    {formatDh(isMonthPaid ? currentMonthSummary.paid : currentMonthSummary.remaining)}
                  </dd>
                </div>
                {currentReductionDh + currentMonthSummary.discount > 0 ? (
                  <div className="sf-money-row">
                    <dt>ريدكسيون</dt>
                    <dd className="money">{formatDh(currentReductionDh + currentMonthSummary.discount)}</dd>
                  </div>
                ) : null}
              </dl>

              {student.next ? <NextDueDate studentId={student.id} next={student.next} admin={profile.role === "admin"} /> : null}
              {canEdit && student.status !== "archived" ? <QuickPay studentId={student.id} monthly={student.monthly} bills={student.bills} choices={choices} dueDay={dueDay} wanted={currMonth} /> : null}
              {profile.role === "admin" ? <PaidMonths studentId={student.id} bills={student.bills} choices={choices} enrolledOn={student.enrolledOn} /> : null}

              <div className="sf-payment-footer">
                {lastPayment ? (
                  <div className="sf-last-receipt">
                    <div className="sf-last-receipt-head">
                      <Receipt size={14} aria-hidden="true" />
                      <span>آخر وصل · {lastPayment.receipt}</span>
                    </div>
                    <p className="sf-last-receipt-meta">
                      {formatDh(lastPayment.amount)} · {formatDay(lastPayment.paidOn)} ·{" "}
                      {methodLabel(lastPayment.method)}
                    </p>
                  </div>
                ) : (
                  <p className="sf-empty-text">ما خلّص والو باقي.</p>
                )}

                {historyMonths.length > 0 ? (
                  <details className="sf-history-details">
                    <summary className="sf-history-summary">
                      <History size={14} aria-hidden="true" />
                      <span>كلشي اللي خلّص ({historyMonths.length})</span>
                    </summary>
                    <div className="sf-history-list">
                      {historyMonths.map(([periodMonth, agg]) => {
                        const paid = agg.remaining <= 0 && agg.due > 0;
                        const monthBalances = student.balances.filter((b) => b.periodMonth === periodMonth);
                        const canRemoveMonth =
                          profile.role === "admin" &&
                          agg.paid === 0 &&
                          monthBalances.length > 0 &&
                          monthBalances.every((b) => b.paid === 0) &&
                          periodMonth === firstMonth;
                        return (
                          <div key={periodMonth} className="sf-history-row">
                            <div>
                              <span className="sf-history-month">{formatMonth(periodMonth)}</span>
                              <span className="sf-history-detail">
                                {formatDh(paid ? agg.paid : agg.remaining)}
                              </span>
                            </div>
                            <span
                              className={
                                paid
                                  ? "sf-status-pill sf-status-paid sf-status-sm"
                                  : "sf-status-pill sf-status-due sf-status-sm"
                              }
                            >
                              {paid ? "خلّص" : "ما خلّصش"}
                            </span>
                            {canRemoveMonth ? (
                              <RemoveMonthButton studentId={student.id} month={periodMonth} label={formatMonth(periodMonth)} />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    <Link className="sf-history-link" href={`/paiements?eleve=${student.id}`}>
                      حل فاللي خلصو ←
                    </Link>
                  </details>
                ) : (
                  <Link className="sf-history-link" href={`/paiements?eleve=${student.id}`}>
                    شوف اللي خلصو ←
                  </Link>
                )}
              </div>
            </section>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
