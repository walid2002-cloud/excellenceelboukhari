"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Receipt, History } from "lucide-react";
import { applyStudentReduction, updateStudent } from "@/lib/actions";
import { resolveSubjectPricing, type PricingPlan } from "@/lib/domain/pricing";
import { formatDay, formatMonth } from "@/lib/dates";
import { formatDh, initials, methodLabel } from "@/lib/format";
import { StudentSubjectsCard } from "@/components/student-subjects-card";
import type { LevelGroupOption } from "@/components/subject-change-modal";
import type { FutureStudentChange, StudentFile } from "@/lib/data";
import type { ActionState } from "@/lib/result";

export function StudentEditForm({
  student,
  levelLabel,
  currentMonth,
  currentMonthSummary,
  lastPayment,
  levelPlans,
  levelGroups,
  futureChanges,
  canSeeMoney,
}: {
  student: StudentFile;
  levelLabel: string;
  currentMonth: string;
  currentMonthSummary: { due: number; paid: number; remaining: number; overpayment: number };
  lastPayment: StudentFile["payments"][number] | null;
  levelPlans: PricingPlan[];
  levelGroups: LevelGroupOption[];
  futureChanges: FutureStudentChange[];
  canSeeMoney: boolean;
}) {
  const router = useRouter();
  const [infoState, infoAction, infoPending] = useActionState(
    updateStudent.bind(null, student.id),
    {} as ActionState,
  );
  const [reductionState, reductionAction, reductionPending] = useActionState(
    applyStudentReduction,
    {} as ActionState,
  );

  const photoInputRef = useRef<HTMLInputElement>(null);
  const existingPhotoUrl = student.hasPhoto
    ? `/api/photos/${student.id}?v=${encodeURIComponent(student.photoPath ?? "1")}`
    : null;
  const [photoPreview, setPhotoPreview] = useState<string | null>(existingPhotoUrl);
  const [photoSelected, setPhotoSelected] = useState(false);

  useEffect(() => {
    setPhotoPreview(existingPhotoUrl);
    setPhotoSelected(false);
  }, [existingPhotoUrl]);

  useEffect(() => {
    if (infoState.ok) {
      setPhotoSelected(false);
      router.refresh();
    }
  }, [infoState.ok, router]);

  useEffect(() => {
    if (reductionState.ok) router.refresh();
  }, [reductionState.ok, router]);

  const currentSubjectIds = useMemo(
    () => [...new Set(student.formula.flatMap((f) => f.subjectDetails.map((s) => s.id)))],
    [student.formula],
  );
  const primaryEnrollment = student.formula[0] ?? null;
  const catalogTotal = student.formula.reduce((sum, f) => sum + f.planPrice, 0);
  const currentMonthlyDue = student.formula.reduce((sum, f) => sum + f.amount, 0);
  const currentReductionDh = Math.max(0, catalogTotal - currentMonthlyDue);

  const [reductionInput, setReductionInput] = useState<number>(currentReductionDh);
  useEffect(() => {
    setReductionInput(currentReductionDh);
  }, [currentReductionDh]);

  const resolvedPricing = useMemo(
    () =>
      resolveSubjectPricing({
        levelPlans,
        subjectIds: currentSubjectIds,
        reductionDh: currentReductionDh,
      }),
    [levelPlans, currentSubjectIds, currentReductionDh],
  );

  const isMonthPaid = currentMonthSummary.remaining <= 0 && currentMonthSummary.due > 0;
  const historyMonths = Object.entries(student.monthTotals)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 6);

  return (
    <div className="sf-edit-wrap">
      {/* 1. Compact Identity Header Form (same structure as Fiche) */}
      <section className="sf-card sf-header-card sf-edit-header-card">
        <form action={infoAction} className="sf-edit-identity-form">
          <input type="hidden" name="photo_path" value={student.photoPath ?? ""} />

          <div className="sf-edit-header-row">
            <div className="sf-edit-avatar-col">
              <button
                type="button"
                className="sf-avatar-btn"
                onClick={() => photoInputRef.current?.click()}
                aria-label={photoPreview ? "Changer la photo" : "Ajouter une photo"}
                title={photoPreview ? "Changer la photo" : "Ajouter une photo"}
              >
                {photoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoPreview} alt={`${student.firstName} ${student.lastName}`} />
                ) : (
                  <span className="sf-avatar-initials">
                    {initials(student.firstName, student.lastName)}
                  </span>
                )}
                <span className="sf-avatar-badge" aria-hidden="true">
                  <Camera size={13} />
                </span>
              </button>
              <input
                ref={photoInputRef}
                type="file"
                name="photo"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setPhotoPreview(URL.createObjectURL(file));
                  setPhotoSelected(true);
                }}
              />
              {photoSelected ? (
                <span className="sf-photo-pending">Photo prête</span>
              ) : null}
            </div>

            <div className="sf-edit-fields-col">
              <div className="sf-edit-title-row">
                <h1>Modifier la fiche</h1>
                <span className="sf-level-pill">
                  <span
                    className="sf-level-dot"
                    style={{ background: student.level.color }}
                    aria-hidden="true"
                  />
                  {levelLabel}
                </span>
              </div>

              <div className="sf-edit-core-fields">
                <label className="field">
                  Nom
                  <input name="last_name" defaultValue={student.lastName} required />
                </label>
                <label className="field">
                  Prénom
                  <input name="first_name" defaultValue={student.firstName} required />
                </label>
                <label className="field">
                  Téléphone
                  <input
                    id="telephone"
                    name="parent_phone"
                    type="tel"
                    defaultValue={student.parentPhone ?? ""}
                    placeholder="06 00 00 00 00"
                  />
                </label>
              </div>
            </div>

            <div className="sf-header-actions sf-edit-actions">
              <Link className="sf-btn-secondary" href={`/eleves/${student.id}`}>
                Annuler
              </Link>
              <button type="submit" className="sf-btn-primary" disabled={infoPending}>
                {infoPending ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </div>

          <details className="sf-edit-more">
            <summary className="sf-more-summary">Plus d&apos;informations</summary>
            <div className="sf-edit-more-grid">
              <label className="field">
                Parent / Tuteur
                <input name="parent_name" defaultValue={student.parentName ?? ""} />
              </label>
              <label className="field">
                Statut
                <select name="status" defaultValue={student.status}>
                  <option value="active">Actif</option>
                  <option value="archived">Archivé</option>
                </select>
              </label>
              <label className="field sf-edit-more-notes">
                Notes
                <textarea name="notes" rows={2} defaultValue={student.notes ?? ""} />
              </label>
            </div>
          </details>

          {infoState.error ? <p className="form-err">{infoState.error}</p> : null}
          {infoState.ok ? <p className="form-ok">{infoState.ok}</p> : null}
        </form>
      </section>

      {/* 2. Same 2-column grid (2/3 Subjects + Scheduled Changes, 1/3 Monthly Payment + Reduction) */}
      <div className="sf-grid">
        <div className="sf-main-col">
          <StudentSubjectsCard
            student={student}
            currentMonth={currentMonth}
            levelPlans={levelPlans}
            levelGroups={levelGroups}
            futureChanges={futureChanges}
            canEdit={true}
            canSeeMoney={canSeeMoney}
            allowTeacherSwitch={true}
          />
        </div>

        {canSeeMoney ? (
          <aside className="sf-side-col">
            <section className="sf-card sf-payment-card">
              <div className="sf-payment-head">
                <div>
                  <h2>Paiement du mois</h2>
                  <p className="sf-payment-month">{formatMonth(currentMonth)}</p>
                </div>
                <span
                  className={
                    isMonthPaid ? "sf-status-pill sf-status-paid" : "sf-status-pill sf-status-due"
                  }
                >
                  {isMonthPaid ? "Payé" : "Reste à payer"}
                </span>
              </div>

              {resolvedPricing?.isPack ? (
                <div className="sf-pack-summary-line">
                  <span>{resolvedPricing.packName}</span>
                  <strong className="money">{formatDh(currentMonthlyDue)} / mois</strong>
                </div>
              ) : null}

              <dl className="sf-money-rows">
                <div className="sf-money-row">
                  <dt>Montant dû</dt>
                  <dd className="money">{formatDh(currentMonthSummary.due)}</dd>
                </div>
                <div className="sf-money-row">
                  <dt>Déjà payé</dt>
                  <dd className="money sf-money-paid">{formatDh(currentMonthSummary.paid)}</dd>
                </div>
                <div className="sf-money-row sf-money-row-total">
                  <dt>Reste à payer</dt>
                  <dd
                    className={
                      currentMonthSummary.remaining > 0
                        ? "money sf-money-remaining"
                        : "money sf-money-settled"
                    }
                  >
                    {formatDh(currentMonthSummary.remaining)}
                  </dd>
                </div>
                {currentMonthSummary.overpayment > 0 ? (
                  <div className="sf-money-row">
                    <dt>Trop-perçu</dt>
                    <dd className="money sf-money-over">
                      {formatDh(currentMonthSummary.overpayment)}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {primaryEnrollment && student.formula.length === 1 ? (
                <form action={reductionAction} className="sf-reduction-box">
                  <input type="hidden" name="student_id" value={student.id} />
                  <input type="hidden" name="enrollment_id" value={primaryEnrollment.id} />
                  <label className="field">
                    Réduction mensuelle (DH)
                    <div className="sf-reduction-row">
                      <input
                        type="number"
                        name="reduction_dh"
                        min={0}
                        max={Math.max(0, catalogTotal - 1)}
                        step={10}
                        value={reductionInput}
                        onChange={(e) => setReductionInput(Number(e.target.value) || 0)}
                      />
                      <button
                        type="submit"
                        className="sf-btn-secondary sf-btn-compact"
                        disabled={reductionPending}
                      >
                        {reductionPending ? "…" : "Appliquer"}
                      </button>
                    </div>
                  </label>
                  {reductionState.error ? <p className="form-err">{reductionState.error}</p> : null}
                  {reductionState.ok ? <p className="form-ok">{reductionState.ok}</p> : null}
                </form>
              ) : currentReductionDh > 0 ? (
                <p className="sf-reduction-note">
                  Réduction appliquée : <strong>{formatDh(currentReductionDh)}</strong>
                </p>
              ) : null}

              {currentMonthSummary.remaining > 0 ? (
                <Link
                  className="sf-btn-secondary sf-btn-full"
                  href={`/paiements?eleve=${student.id}&nouveau=1`}
                >
                  Encaisser
                </Link>
              ) : null}

              <div className="sf-payment-footer">
                {lastPayment ? (
                  <div className="sf-last-receipt">
                    <div className="sf-last-receipt-head">
                      <Receipt size={14} aria-hidden="true" />
                      <span>Dernier reçu · {lastPayment.receipt}</span>
                    </div>
                    <p className="sf-last-receipt-meta">
                      {formatDh(lastPayment.amount)} · {formatDay(lastPayment.paidOn)} ·{" "}
                      {methodLabel(lastPayment.method)}
                    </p>
                  </div>
                ) : (
                  <p className="sf-empty-text">Aucun règlement enregistré.</p>
                )}

                {historyMonths.length > 0 ? (
                  <details className="sf-history-details">
                    <summary className="sf-history-summary">
                      <History size={14} aria-hidden="true" />
                      <span>Historique des paiements ({historyMonths.length})</span>
                    </summary>
                    <div className="sf-history-list">
                      {historyMonths.map(([periodMonth, agg]) => {
                        const paid = agg.remaining <= 0 && agg.due > 0;
                        return (
                          <div key={periodMonth} className="sf-history-row">
                            <div>
                              <span className="sf-history-month">{formatMonth(periodMonth)}</span>
                              <span className="sf-history-detail">
                                {formatDh(agg.paid)} / {formatDh(agg.due)}
                              </span>
                            </div>
                            <span
                              className={
                                paid
                                  ? "sf-status-pill sf-status-paid sf-status-sm"
                                  : "sf-status-pill sf-status-due sf-status-sm"
                              }
                            >
                              {paid ? "Payé" : `Reste ${formatDh(agg.remaining)}`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <Link className="sf-history-link" href={`/paiements?eleve=${student.id}`}>
                      Ouvrir dans Encaissements →
                    </Link>
                  </details>
                ) : null}
              </div>
            </section>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
