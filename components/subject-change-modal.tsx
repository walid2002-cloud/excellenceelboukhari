"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applyStudentSubjectChange } from "@/lib/actions";
import { resolveSubjectPricing, type PricingPlan } from "@/lib/domain/pricing";
import { formatDh } from "@/lib/format";
import { formatDay, formatMonth, monthEnd, shiftMonth, todayInCasablanca } from "@/lib/dates";
import { firstMonthAmount, prorationFor, ruleShortLabel } from "@/lib/domain/proration";
import type { ActionState } from "@/lib/result";

export type LevelGroupOption = {
  id: string;
  name: string;
  subjectId: string;
  subjectName: string;
  teacherName: string;
};

export type SubjectChangeModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess?: (message: string) => void;
  studentId: string;
  mode: "add" | "remove";
  initialSubjectId?: string;
  currentMonth: string; // YYYY-MM-01
  currentSubjectIds: string[];
  currentMonthlyDue: number;
  currentReductionDh: number;
  levelPlans: PricingPlan[];
  levelGroups: LevelGroupOption[];
  monthTotals: Record<string, { due: number; paid: number; remaining: number; overpayment: number }>;
  canSeeMoney: boolean;
};

const MONTHS_FR = [
  { value: "01", label: "Janvier" },
  { value: "02", label: "Février" },
  { value: "03", label: "Mars" },
  { value: "04", label: "Avril" },
  { value: "05", label: "Mai" },
  { value: "06", label: "Juin" },
  { value: "07", label: "Juillet" },
  { value: "08", label: "Août" },
  { value: "09", label: "Septembre" },
  { value: "10", label: "Octobre" },
  { value: "11", label: "Novembre" },
  { value: "12", label: "Décembre" },
];

type PreviewWithRule = {
  newRemaining: number;
  dateRule: {
    rule: ReturnType<typeof prorationFor>;
    added: number;
    charge: number;
    coveredMonths: string[];
    nextMonthOthers: number;
  };
};

function validPreviewForRule(preview: unknown): preview is PreviewWithRule {
  return Boolean(preview && typeof preview === "object" && "dateRule" in preview && (preview as PreviewWithRule).dateRule);
}

function SubjectChangeModalInner(props: Omit<SubjectChangeModalProps, "open">) {
  const {
    onClose,
    onSuccess,
    studentId,
    mode,
    initialSubjectId,
    currentMonth,
    currentSubjectIds,
    currentMonthlyDue,
    currentReductionDh,
    levelPlans,
    levelGroups,
    monthTotals,
    canSeeMoney,
  } = props;

  const router = useRouter();
  const nextMonth = useMemo(() => shiftMonth(currentMonth, 1), [currentMonth]);
  const [currYear] = currentMonth.split("-").map(Number);

  const allLevelSubjects = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const plan of levelPlans) {
      for (const s of plan.subjects) {
        if (!map.has(s.id)) map.set(s.id, s);
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [levelPlans]);

  const addableSubjects = useMemo(
    () => allLevelSubjects.filter((s) => !currentSubjectIds.includes(s.id)),
    [allLevelSubjects, currentSubjectIds],
  );

  const defaultSubjectId =
    initialSubjectId ?? (mode === "add" ? (addableSubjects[0]?.id ?? "") : "");
  const [subjectId, setSubjectId] = useState<string>(defaultSubjectId);
  const [groupId, setGroupId] = useState<string>(
    () => levelGroups.find((g) => g.subjectId === defaultSubjectId)?.id ?? "",
  );
  const [monthChoice, setMonthChoice] = useState<"current" | "next" | "custom">("current");
  const nextParts = nextMonth.split("-");
  const [customYear, setCustomYear] = useState<string>(nextParts[0]);
  const [customMonth, setCustomMonth] = useState<string>(nextParts[1]);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "transfer" | "check">("cash");
  const todayIso = todayInCasablanca();
  const [effectiveOn, setEffectiveOn] = useState<string>(
    todayIso.slice(0, 7) === currentMonth.slice(0, 7) ? todayIso : currentMonth,
  );
  const [idempotencyKey] = useState<string>(() => crypto.randomUUID());
  const submittedRef = useRef(false);

  useEffect(() => {
    if (mode !== "add" || !subjectId) return;
    const matching = levelGroups.filter((g) => g.subjectId === subjectId);
    if (!matching.some((g) => g.id === groupId)) {
      setGroupId(matching[0]?.id ?? "");
    }
  }, [mode, subjectId, levelGroups, groupId]);

  const effectiveMonth = useMemo(() => {
    if (monthChoice === "current") return currentMonth;
    if (monthChoice === "next") return nextMonth;
    return `${customYear}-${customMonth}-01`;
  }, [monthChoice, currentMonth, nextMonth, customYear, customMonth]);

  const isPastMonth = effectiveMonth < currentMonth;
  const targetSubject = allLevelSubjects.find((s) => s.id === subjectId);
  const matchingGroups = useMemo(
    () => levelGroups.filter((g) => g.subjectId === subjectId),
    [levelGroups, subjectId],
  );

  const preview = useMemo(() => {
    if (!subjectId) return null;
    const nextSubjectIds =
      mode === "add"
        ? [...new Set([...currentSubjectIds, subjectId])]
        : currentSubjectIds.filter((id) => id !== subjectId);
    if (nextSubjectIds.length === 0) return { empty: true as const };

    const pricing = resolveSubjectPricing({
      levelPlans,
      subjectIds: nextSubjectIds,
      reductionDh: currentReductionDh,
    });
    if (!pricing) return { unsupported: true as const };

    const monthMoney = monthTotals[effectiveMonth];
    const paid = monthMoney?.paid ?? 0;
    let newRemaining = Math.max(0, pricing.monthlyTotal - paid);
    const newOverpayment = Math.max(0, paid - pricing.monthlyTotal);

    // Ajout dans le mois en cours : règle selon la date (même calcul que la base).
    let dateRule: {
      rule: ReturnType<typeof prorationFor>;
      added: number;
      charge: number;
      coveredMonths: string[];
      nextMonthOthers: number;
    } | null = null;
    if (mode === "add" && effectiveMonth === currentMonth) {
      const rule = prorationFor(effectiveOn);
      const added = Math.max(0, pricing.monthlyTotal - currentMonthlyDue);
      const charge = rule.rule === "two_months" ? added : firstMonthAmount(added, rule);
      if (rule.rule === "two_months") {
        newRemaining = charge;
      } else {
        const billed = monthMoney?.due ?? currentMonthlyDue;
        newRemaining = Math.max(0, billed + charge - paid);
      }
      dateRule = {
        rule,
        added,
        charge,
        coveredMonths: rule.coveredMonths,
        nextMonthOthers: rule.rule === "two_months" ? Math.max(0, pricing.monthlyTotal - charge) : 0,
      };
    }

    return {
      empty: false as const,
      unsupported: false as const,
      pricing,
      beforeTotal: currentMonthlyDue,
      afterTotal: pricing.monthlyTotal,
      paid: dateRule?.rule.rule === "two_months" ? 0 : paid,
      newRemaining,
      newOverpayment: dateRule ? 0 : newOverpayment,
      dateRule,
    };
  }, [
    subjectId,
    mode,
    currentSubjectIds,
    levelPlans,
    currentReductionDh,
    monthTotals,
    effectiveMonth,
    currentMonthlyDue,
    effectiveOn,
  ]);

  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    applyStudentSubjectChange,
    {},
  );

  useEffect(() => {
    if (state.error) {
      submittedRef.current = false;
    }
  }, [state.error]);

  useEffect(() => {
    if (state.ok) {
      onSuccess?.(state.ok);
      router.refresh();
      onClose();
    }
  }, [state.ok, onClose, onSuccess, router]);

  const years = [currYear, currYear + 1, currYear + 2];
  const validPreview =
    preview &&
    !("empty" in preview && preview.empty) &&
    !("unsupported" in preview && preview.unsupported)
      ? preview
      : null;

  const amountToCollect =
    canSeeMoney && validPreview ? validPreview.newRemaining : 0;
  const shouldCollect = amountToCollect > 0;
  const amountToRefund =
    canSeeMoney && mode === "remove" && validPreview ? validPreview.newOverpayment : 0;
  const shouldRefund = amountToRefund > 0;

  const canConfirm =
    Boolean(subjectId) && !isPastMonth && Boolean(validPreview) && !pending;

  const primaryButtonLabel = pending
    ? "Enregistrement…"
    : shouldCollect
      ? `Encaisser ${formatDh(amountToCollect)}`
      : shouldRefund
        ? `Retirer et rembourser ${formatDh(amountToRefund)}`
        : "Confirmer";

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subject-change-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-head">
          <h2 id="subject-change-modal-title">
            {mode === "add"
              ? "Ajouter une matière"
              : `Retirer ${targetSubject?.name ?? "une matière"}`}
          </h2>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Fermer"
            disabled={pending}
          >
            ×
          </button>
        </div>

        <form
          action={formAction}
          className="stack"
          onSubmit={(e) => {
            if (submittedRef.current || pending) {
              e.preventDefault();
              return;
            }
            submittedRef.current = true;
          }}
        >
          <input type="hidden" name="student_id" value={studentId} />
          <input type="hidden" name="kind" value={mode} />
          <input type="hidden" name="subject_id" value={subjectId} />
          <input type="hidden" name="group_id" value={mode === "add" ? groupId : ""} />
          <input type="hidden" name="effective_month" value={effectiveMonth} />
          <input type="hidden" name="effective_on" value={mode === "add" && effectiveMonth === currentMonth ? effectiveOn : ""} />
          <input type="hidden" name="collect_payment" value={shouldCollect ? "1" : "0"} />
          <input type="hidden" name="refund_overpayment" value={shouldRefund ? "1" : "0"} />
          <input type="hidden" name="payment_method" value={paymentMethod} />
          <input type="hidden" name="idempotency_key" value={idempotencyKey} />

          {mode === "add" ? (
            addableSubjects.length === 0 ? (
              <p className="muted">
                Cet élève est déjà inscrit à toutes les matières disponibles pour son niveau.
              </p>
            ) : (
              <>
                <label className="field">
                  Matière à ajouter
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    required
                  >
                    {addableSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                {matchingGroups.length > 0 ? (
                  <label className="field">
                    Professeur / cours
                    <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                      {matchingGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.teacherName} ({g.name})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </>
            )
          ) : (
            <p className="modal-subject-banner">
              Matière concernée : <strong>{targetSubject?.name ?? "—"}</strong>
            </p>
          )}

          <fieldset className="month-picker-fieldset">
            <legend>À partir de quel mois ?</legend>
            <div className="month-choice-grid">
              <label
                className={`month-choice-card${monthChoice === "current" ? " is-selected" : ""}`}
              >
                <input
                  type="radio"
                  name="month_choice_ui"
                  value="current"
                  checked={monthChoice === "current"}
                  onChange={() => setMonthChoice("current")}
                />
                <span>
                  <strong>Ce mois-ci</strong>
                  <small>{formatMonth(currentMonth)}</small>
                </span>
              </label>

              <label
                className={`month-choice-card${monthChoice === "next" ? " is-selected" : ""}`}
              >
                <input
                  type="radio"
                  name="month_choice_ui"
                  value="next"
                  checked={monthChoice === "next"}
                  onChange={() => setMonthChoice("next")}
                />
                <span>
                  <strong>Le mois prochain</strong>
                  <small>{formatMonth(nextMonth)}</small>
                </span>
              </label>

              <label
                className={`month-choice-card${monthChoice === "custom" ? " is-selected" : ""}`}
              >
                <input
                  type="radio"
                  name="month_choice_ui"
                  value="custom"
                  checked={monthChoice === "custom"}
                  onChange={() => setMonthChoice("custom")}
                />
                <span>
                  <strong>Choisir un autre mois</strong>
                  <small>Ex. mars 2027</small>
                </span>
              </label>
            </div>

            {monthChoice === "custom" ? (
              <div className="custom-month-row">
                <label className="field">
                  Mois
                  <select value={customMonth} onChange={(e) => setCustomMonth(e.target.value)}>
                    {MONTHS_FR.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Année
                  <select value={customYear} onChange={(e) => setCustomYear(e.target.value)}>
                    {years.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}

            {isPastMonth ? (
              <p className="form-err">Choisissez le mois en cours ou un mois futur.</p>
            ) : null}
          </fieldset>

          {mode === "add" && monthChoice === "current" ? (
            <label className="field">
              Date d&apos;ajout de la matière
              <input
                type="date"
                value={effectiveOn}
                min={currentMonth}
                max={monthEnd(currentMonth)}
                onChange={(e) => e.target.value && setEffectiveOn(e.target.value)}
              />
            </label>
          ) : null}

          {canSeeMoney && validPreviewForRule(preview) ? (
            <div className="prorata-box" aria-live="polite">
              <div className="prorata-head">
                <span className={`prorata-chip is-${preview.dateRule.rule.rule}`}>
                  {ruleShortLabel(preview.dateRule.rule.rule)}
                </span>
                <span>{preview.dateRule.rule.label}</span>
              </div>
              <dl className="prorata-grid">
                <div><dt>Date effective</dt><dd>{formatDay(effectiveOn)}</dd></div>
                <div><dt>Tarif mensuel normal</dt><dd>{formatDh(preview.dateRule.added)}</dd></div>
                <div><dt>Facturé pour cette matière</dt><dd>{formatDh(preview.dateRule.charge)}</dd></div>
                <div><dt>Mois couverts</dt><dd>{preview.dateRule.coveredMonths.map((m) => formatMonth(m)).join(" + ")}</dd></div>
                <div className="is-strong"><dt>À encaisser maintenant</dt><dd>{formatDh(preview.newRemaining)}</dd></div>
                <div><dt>Reste à payer ensuite</dt><dd>{formatDh(0)}</dd></div>
              </dl>
              {preview.dateRule.rule.rule === "two_months" ? (
                <p className="prorata-note">
                  Rien n&apos;est facturé pour la fin de {formatMonth(currentMonth)}. En {formatMonth(preview.dateRule.rule.billedMonth)}, cette matière est déjà payée ;
                  les autres matières ({formatDh(preview.dateRule.nextMonthOthers)}) restent dues à leur échéance normale.
                </p>
              ) : preview.dateRule.rule.rule === "half" ? (
                <p className="prorata-note">À partir de {formatMonth(shiftMonth(currentMonth, 1))}, le tarif normal de {formatDh(preview.dateRule.added)} s&apos;applique.</p>
              ) : null}
            </div>
          ) : null}

          {/* Live confirmation preview */}
          {preview && "empty" in preview && preview.empty ? (
            <p className="form-err">
              L&apos;élève doit conserver au moins une matière (ou archivez la fiche).
            </p>
          ) : preview && "unsupported" in preview && preview.unsupported ? (
            <p className="form-err">
              Aucun tarif n&apos;est configuré pour cette combinaison de matières.
            </p>
          ) : validPreview ? (
            <div className="preview-box">
              <div className="preview-row">
                <span>Mois d&apos;application</span>
                <strong>{formatMonth(effectiveMonth)}</strong>
              </div>
              {effectiveMonth > currentMonth ? (
                <p className="preview-note">
                  {mode === "remove"
                    ? `${targetSubject?.name} reste active jusqu'en ${formatMonth(shiftMonth(effectiveMonth, -1))} et sera retirée à partir de ${formatMonth(effectiveMonth)}.`
                    : `${targetSubject?.name} et le nouveau tarif s'appliqueront à partir de ${formatMonth(effectiveMonth)}.`}
                  {shouldCollect
                    ? ` Le paiement reçu aujourd'hui sera rattaché à ${formatMonth(effectiveMonth)}.`
                    : " Les paiements existants sont conservés."}
                </p>
              ) : null}
              {canSeeMoney ? (
                <>
                  <div className="preview-row">
                    <span>Nouveau tarif mensuel ({validPreview.pricing.planLabel})</span>
                    <strong className="money">{formatDh(validPreview.afterTotal)}</strong>
                  </div>
                  <div className="preview-payment-box">
                    <div className="preview-row">
                      <span>Déjà payé ({formatMonth(effectiveMonth)})</span>
                      <strong className="money">{formatDh(validPreview.paid)}</strong>
                    </div>
                    {validPreview.newOverpayment > 0 ? (
                      <div className="preview-row preview-highlight-over">
                        <span>
                          {mode === "remove"
                            ? "À retirer des encaissements (remboursement)"
                            : "Trop-perçu (paiements existants conservés)"}
                        </span>
                        <strong className="money">
                          {mode === "remove" ? `-${formatDh(validPreview.newOverpayment)}` : formatDh(validPreview.newOverpayment)}
                        </strong>
                      </div>
                    ) : validPreview.newRemaining > 0 ? (
                      <div className="preview-row preview-highlight-due">
                        <span>À encaisser maintenant</span>
                        <strong className="money">{formatDh(validPreview.newRemaining)}</strong>
                      </div>
                    ) : (
                      <div className="preview-row">
                        <span>Solde du mois</span>
                        <strong>Déjà réglé (0 DH)</strong>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          {shouldCollect ? (
            <label className="field">
              Mode de règlement
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as "cash" | "transfer" | "check")
                }
                disabled={pending}
              >
                <option value="cash">Espèces</option>
                <option value="transfer">Virement</option>
                <option value="check">Chèque</option>
              </select>
            </label>
          ) : null}

          {state.error ? <p className="form-err">{state.error}</p> : null}

          <div className="modal-actions">
            <button
              type="button"
              className="sf-btn-secondary"
              onClick={onClose}
              disabled={pending}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="sf-btn-primary"
              disabled={!canConfirm}
            >
              {primaryButtonLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SubjectChangeModal(props: SubjectChangeModalProps) {
  if (!props.open) return null;
  return (
    <SubjectChangeModalInner
      key={`${props.mode}-${props.initialSubjectId ?? "new"}`}
      {...props}
    />
  );
}
