"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createCenterExpense,
  recordExpensePayment,
  updateCenterExpense,
  voidCenterExpense,
  voidExpensePayment,
} from "@/lib/actions";
import { shiftDay } from "@/lib/domain/caisse";
import { formatDay, formatMonth, todayInCasablanca } from "@/lib/dates";
import { formatDh, methodLabel } from "@/lib/format";
import { getMessages, localeTag, type Locale } from "@/lib/i18n/core";
import type { ExpenseCategory, ExpenseItem, ExpenseStatus } from "@/lib/data";
import { ChargesToolbar } from "@/components/charges-toolbar";
import { StatusBadge } from "@/components/ui";

function computeExpenseStatus(amountDue: number, paid: number, dueDate: string, today: string): ExpenseStatus {
  const remaining = Math.max(0, amountDue - paid);
  if (remaining <= 0) return "paid";
  if (today > dueDate) return "overdue";
  if (paid > 0) return "partial";
  return "open";
}

function matchesStatusFilter(status: ExpenseStatus, filter?: string): boolean {
  if (!filter) return true;
  if (filter === "open") return status === "open" || status === "overdue";
  return status === filter;
}

export function ChargesWorkspace({
  month,
  today: serverToday,
  locale,
  manage,
  categories,
  initialRows,
  selectedCategory,
  selectedStatus,
  initialSettleId,
  pdfHref,
}: {
  month: string;
  today: string;
  locale: Locale;
  manage: boolean;
  categories: ExpenseCategory[];
  initialRows: ExpenseItem[];
  selectedCategory?: string;
  selectedStatus?: string;
  initialSettleId?: string;
  pdfHref: string;
}) {
  // Un formulaire laissé ouvert suit la date du Maroc, sauf date choisie manuellement.
  const [today, setToday] = useState(serverToday);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      setToday(todayInCasablanca());
      timer = setTimeout(sync, 60_050 - Date.now() % 60_000);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [serverToday]);
  const m = getMessages(locale);
  const tag = localeTag(locale);

  const [rows, setRows] = useState<ExpenseItem[]>(initialRows);

  // Sync rows when server props change (month / category / status filter switch)
  useEffect(() => {
    setRows(initialRows);
  }, [initialRows, month, selectedCategory, selectedStatus]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  // Always derive KPI totals directly from the current rows
  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, row) => ({
          due: sum.due + row.amountDue,
          paid: sum.paid + row.paid,
          remaining: sum.remaining + row.remaining,
        }),
        { due: 0, paid: 0, remaining: 0 },
      ),
    [rows],
  );

  // --- Quick Add Expense state ---
  const [label, setLabel] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [categoryId, setCategoryId] = useState(selectedCategory || categories[0]?.id || "");
  const [adding, setAdding] = useState(false);
  const [addFeedback, setAddFeedback] = useState<{ ok?: string; error?: string }>({});
  const addingLockRef = useRef(false);

  useEffect(() => {
    if (selectedCategory) setCategoryId(selectedCategory);
  }, [selectedCategory]);

  // Date réelle de la dépense : aujourd'hui par défaut, mais on peut choisir hier (dépense saisie après minuit).
  const [expenseDate, setExpenseDate] = useState(today);
  const [dateTouched, setDateTouched] = useState(false);

  const yesterday = shiftDay(today, -1);
  function dayButtons(selected: string, choose: (day: string) => void, busy: boolean) {
    return (
      <div className="expense-days">
        {[today, yesterday].map((day, index) => (
          <button key={day} type="button" disabled={busy} aria-pressed={selected === day}
            onClick={() => choose(day)}>
            {["اليوم", "البارح"][index]}
          </button>
        ))}
      </div>
    );
  }

  async function handleAddSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (addingLockRef.current) return;
    addingLockRef.current = true;
    setAdding(true);
    setAddFeedback({});

    try {
      const fd = new FormData();
      fd.set("label", label.trim());
      fd.set("amount_due_dh", amountInput);
      fd.set("category_id", categoryId);
      const displayedDate = dateTouched ? expenseDate : today;
      if (!dateTouched && today !== todayInCasablanca()) {
        setToday(todayInCasablanca());
        setAddFeedback({ error: "تبدل النهار، تأكد من التاريخ." });
        return;
      }
      fd.set("due_date", displayedDate);
      fd.set("idempotency_key", crypto.randomUUID());

      const res = await createCenterExpense({}, fd);
      if (res.error) {
        setAddFeedback({ error: res.error });
        return;
      }

      if (res.expense) {
        const exp = res.expense;
        const paid = res.payment ? res.payment.amount : 0;
        const remaining = Math.max(0, exp.amountDue - paid);
        const status = computeExpenseStatus(exp.amountDue, paid, exp.dueDate, today);
        const newItem: ExpenseItem = {
          id: exp.id,
          label: exp.label,
          categoryId: exp.categoryId,
          categoryName: categoryMap.get(exp.categoryId) ?? "مصروف",
          amountDue: exp.amountDue,
          paid,
          remaining,
          periodMonth: exp.periodMonth,
          dueDate: exp.dueDate,
          notes: exp.notes,
          attachmentPath: null,
          status,
          voided: false,
          payments: res.payment
            ? [
                {
                  id: res.payment.id,
                  amount: res.payment.amount,
                  paidOn: res.payment.paidOn,
                  method: res.payment.method,
                  notes: res.payment.notes,
                  voided: false,
                },
              ]
            : [],
        };

        const fitsCategory = !selectedCategory || selectedCategory === newItem.categoryId;
        const fitsStatus = matchesStatusFilter(newItem.status, selectedStatus);
        if (fitsCategory && fitsStatus && exp.periodMonth.slice(0, 7) === month.slice(0, 7)) {
          setRows((prev) => (prev.some((r) => r.id === newItem.id) ? prev : [newItem, ...prev]));
        }
      }

      setLabel("");
      setAmountInput("");
      setDateTouched(false);
      setAddFeedback({ ok: (res.ok ?? "المصروف تزاد.") + " · " + formatDay(displayedDate, tag) });
    } finally {
      setAdding(false);
      addingLockRef.current = false;
    }
  }

  // --- Inline Settlement (Régler) state ---
  const [settlingId, setSettlingId] = useState<string | null>(initialSettleId ?? null);
  const [settleAmount, setSettleAmount] = useState<string>("");
  const [settleDate, setSettleDate] = useState<string>(today);
  const [settleMethod, setSettleMethod] = useState<string>("cash");
  const [settlingBusy, setSettlingBusy] = useState(false);
  const [settleFeedback, setSettleFeedback] = useState<{ ok?: string; error?: string }>({});
  const settleLockRef = useRef(false);

  function openSettle(row: ExpenseItem) {
    setSettlingId(row.id);
    setSettleAmount(String(row.remaining));
    setSettleDate(todayInCasablanca());
    setSettleMethod("cash");
    setSettleFeedback({});
  }

  async function handleSettleSubmit(event: React.FormEvent<HTMLFormElement>, row: ExpenseItem) {
    event.preventDefault();
    if (settleLockRef.current) return;
    settleLockRef.current = true;
    setSettlingBusy(true);
    setSettleFeedback({});

    try {
      const fd = new FormData();
      fd.set("expense_id", row.id);
      fd.set("amount", settleAmount);
      fd.set("paid_on", settleDate);
      fd.set("method", settleMethod);
      fd.set("idempotency_key", crypto.randomUUID());

      const res = await recordExpensePayment({}, fd);
      if (res.error) {
        setSettleFeedback({ error: res.error });
        return;
      }

      if (res.payment) {
        const pay = res.payment;
        setRows((prev) =>
          prev
            .map((item) => {
              if (item.id !== row.id) return item;
              const nextPayments = [
                ...item.payments,
                {
                  id: pay.id,
                  amount: pay.amount,
                  paidOn: pay.paidOn,
                  method: pay.method,
                  notes: pay.notes,
                  voided: false,
                },
              ];
              const nextPaid = nextPayments
                .filter((p) => !p.voided)
                .reduce((sum, p) => sum + p.amount, 0);
              const nextRemaining = Math.max(0, item.amountDue - nextPaid);
              const nextStatus = computeExpenseStatus(item.amountDue, nextPaid, item.dueDate, today);
              return {
                ...item,
                payments: nextPayments,
                paid: nextPaid,
                remaining: nextRemaining,
                status: nextStatus,
              };
            })
            .filter((item) => matchesStatusFilter(item.status, selectedStatus)),
        );
      }

      setSettlingId(null);
      setSettleFeedback({ ok: res.ok ?? "الخلاص تسجل." });
    } finally {
      setSettlingBusy(false);
      settleLockRef.current = false;
    }
  }

  // --- Edit (Modifier) state ---
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ label: "", amount: "", categoryId: "", date: "" });
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function openEdit(row: ExpenseItem) {
    setSettlingId(null);
    setEditingId(row.id);
    setEditDraft({ label: row.label, amount: String(row.amountDue), categoryId: row.categoryId, date: row.dueDate });
    setEditError(null);
  }

  async function handleEditSubmit(event: React.FormEvent<HTMLFormElement>, row: ExpenseItem) {
    event.preventDefault();
    if (editBusy) return;
    setEditBusy(true);
    setEditError(null);
    try {
      const fd = new FormData();
      fd.set("expense_id", row.id);
      fd.set("label", editDraft.label.trim());
      fd.set("amount_due_dh", editDraft.amount);
      fd.set("category_id", editDraft.categoryId);
      fd.set("due_date", editDraft.date);
      const res = await updateCenterExpense({}, fd);
      if (res.error) {
        setEditError(res.error);
        return;
      }
      const exp = res.expense;
      const pay = res.payment;
      if (exp) {
        setRows((prev) =>
          prev
            .map((item) => {
              if (item.id !== row.id) return item;
              const payments = pay
                ? [
                    ...item.payments.map((p) => ({ ...p, voided: true })),
                    { id: pay.id, amount: pay.amount, paidOn: pay.paidOn, method: pay.method, notes: pay.notes, voided: false },
                  ]
                : item.payments;
              const paid = payments.filter((p) => !p.voided).reduce((sum, p) => sum + p.amount, 0);
              return {
                ...item,
                label: exp.label,
                categoryId: exp.categoryId,
                categoryName: categoryMap.get(exp.categoryId) ?? item.categoryName,
                amountDue: exp.amountDue,
                periodMonth: exp.periodMonth,
                dueDate: exp.dueDate,
                payments,
                paid,
                remaining: Math.max(0, exp.amountDue - paid),
                status: computeExpenseStatus(exp.amountDue, paid, exp.dueDate, today),
              };
            })
            .filter(
              (item) =>
                item.periodMonth.slice(0, 7) === month.slice(0, 7) &&
                (!selectedCategory || item.categoryId === selectedCategory) &&
                matchesStatusFilter(item.status, selectedStatus),
            ),
        );
      }
      setEditingId(null);
      setSettleFeedback({ ok: res.ok ?? "المصروف تبدل." });
    } finally {
      setEditBusy(false);
    }
  }

  // --- Void expense / void payment ---
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  // Une annulation demande toujours une confirmation : on enregistre ce qui attend un « oui ».
  const [confirming, setConfirming] = useState<string | null>(null);

  async function handleVoidExpense(row: ExpenseItem) {
    if (busyRowId) return;
    setBusyRowId(row.id);
    try {
      const fd = new FormData();
      fd.set("expense_id", row.id);
      fd.set("reason", "Annulation charge");
      const res = await voidCenterExpense({}, fd);
      if (!res.error) {
        setRows((prev) => prev.filter((item) => item.id !== row.id));
        if (settlingId === row.id) setSettlingId(null);
      }
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleVoidPayment(row: ExpenseItem, paymentId: string) {
    if (busyRowId) return;
    setBusyRowId(paymentId);
    try {
      const fd = new FormData();
      fd.set("payment_id", paymentId);
      fd.set("reason", "Annulation règlement");
      const res = await voidExpensePayment({}, fd);
      if (!res.error) {
        setRows((prev) =>
          prev
            .map((item) => {
              if (item.id !== row.id) return item;
              const nextPayments = item.payments.map((p) =>
                p.id === paymentId ? { ...p, voided: true } : p,
              );
              const nextPaid = nextPayments
                .filter((p) => !p.voided)
                .reduce((sum, p) => sum + p.amount, 0);
              const nextRemaining = Math.max(0, item.amountDue - nextPaid);
              const nextStatus = computeExpenseStatus(item.amountDue, nextPaid, item.dueDate, today);
              return {
                ...item,
                payments: nextPayments,
                paid: nextPaid,
                remaining: nextRemaining,
                status: nextStatus,
              };
            })
            .filter((item) => matchesStatusFilter(item.status, selectedStatus)),
        );
      }
    } finally {
      setBusyRowId(null);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">{m.pages.charges.kicker}</p>
          <h1>{m.pages.charges.title}</h1>
          <p className="lead">
            {formatMonth(month, tag)} · {m.common.remaining} {formatDh(totals.remaining, locale)}
          </p>
        </div>
        <div className="page-actions">
          <a className="btn-ghost" href={pdfHref}>
            {m.common.exportPdf}
          </a>
        </div>
      </div>

      {manage ? (
        <section className="charge-quick card">
          <h2>{m.charges.new}</h2>
          <form onSubmit={handleAddSubmit} className="charge-quick-form">
            <label className="field charge-type">
              {m.charges.type}
              <input
                name="label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={m.charges.typePlaceholder}
                required
                autoComplete="off"
                disabled={adding}
              />
            </label>
            <label className="field charge-price">
              {m.charges.price}
              <input
                type="number"
                name="amount_due_dh"
                min={1}
                step={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0"
                required
                disabled={adding}
              />
            </label>
            <label className="field charge-category">
              {m.common.category}
              <select
                name="category_id"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
                disabled={adding}
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="field charge-date">
              <label htmlFor="charge-date">{"نهار المصروف"}</label>
              {dayButtons(dateTouched ? expenseDate : today, day => {
                setExpenseDate(day);
                setDateTouched(day !== today);
              }, adding)}
              <input
                type="date"
                id="charge-date" name="due_date"
                value={dateTouched ? expenseDate : today}
                max={today}
                onChange={(e) => {
                  setExpenseDate(e.target.value);
                  setDateTouched(true);
                }}
                required
                disabled={adding}
              />
            </div>
            <button type="submit" className="btn-rose" disabled={adding}>
              {adding ? "كنزيدو…" : m.common.add}
            </button>
          </form>
          {addFeedback.error ? (
            <p className="form-err" style={{ marginTop: 8 }}>
              {addFeedback.error}
            </p>
          ) : null}
          {addFeedback.ok ? (
            <p className="form-ok" style={{ marginTop: 8 }}>
              {addFeedback.ok}
            </p>
          ) : null}
        </section>
      ) : null}

      <ChargesToolbar
        month={month}
        categories={categories}
        category={selectedCategory}
        status={selectedStatus}
      />

      <section className="grid-stats" style={{ marginBottom: 16 }}>
        <article className="card">
          <p className="stat-label">{m.charges.committed}</p>
          <p className="stat-value" data-testid="charges-total-due">
            {formatDh(totals.due, locale)}
          </p>
        </article>
        <article className="card">
          <p className="stat-label">{m.common.paid}</p>
          <p className="stat-value" data-testid="charges-total-paid">
            {formatDh(totals.paid, locale)}
          </p>
        </article>
        <article className="card">
          <p className="stat-label">{m.common.remaining}</p>
          <p className="stat-value" data-testid="charges-total-remaining">
            {formatDh(totals.remaining, locale)}
          </p>
        </article>
      </section>

      {settleFeedback.ok ? (
        <p className="form-ok" style={{ marginBottom: 12 }}>
          {settleFeedback.ok}
        </p>
      ) : null}

      <div className="list">
        {rows.map((row) => {
          const activePayments = row.payments.filter((payment) => !payment.voided);
          const isSettlingThis = manage && settlingId === row.id && row.remaining > 0;

          return (
            <article key={row.id} className="card" data-expense-id={row.id}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <h2 style={{ margin: 0 }}>{row.label}</h2>
                  <p className="muted">
                    {row.categoryName} · {formatDay(row.dueDate, tag)}
                  </p>
                </div>
                <StatusBadge status={row.status === "open" ? "open" : row.status} locale={locale} />
              </div>

              <p style={{ margin: "10px 0" }}>
                {m.common.due} <strong>{formatDh(row.amountDue, locale)}</strong>
                {" · "}
                {m.common.paid} <strong>{formatDh(row.paid, locale)}</strong>
                {" · "}
                {m.common.remaining}{" "}
                <strong className="money">{formatDh(row.remaining, locale)}</strong>
              </p>

              {activePayments.length > 0 ? (
                <p className="muted">
                  {activePayments
                    .map(
                      (payment) =>
                        `${formatDay(payment.paidOn, tag)} ${formatDh(payment.amount, locale)} (${methodLabel(payment.method, locale)})`,
                    )
                    .join(" · ")}
                </p>
              ) : null}

              {manage ? (
                <div className="row" style={{ marginTop: 10 }}>
                  {row.remaining > 0 ? (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        setEditingId(null);
                        if (isSettlingThis) setSettlingId(null);
                        else openSettle(row);
                      }}
                    >
                      {isSettlingThis ? m.common.cancel : m.charges.settle}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => (editingId === row.id ? setEditingId(null) : openEdit(row))}
                  >
                    {editingId === row.id ? m.common.cancel : m.charges.edit}
                  </button>
                  {confirming === row.id ? (
                    <span className="charge-sure">
                      <strong>متأكد بغيتي تمسح هاد المصروف؟</strong>
                      <button type="button" className="btn-rose" disabled={busyRowId === row.id} onClick={async () => { await handleVoidExpense(row); setConfirming(null); }}>
                        {busyRowId === row.id ? "…" : "آه، مسحو"}
                      </button>
                      <button type="button" className="btn-ghost" onClick={() => setConfirming(null)}>لا</button>
                    </span>
                  ) : (
                    <button type="button" className="btn-ghost" onClick={() => setConfirming(row.id)}>مسح</button>
                  )}
                  {activePayments.map((payment) => confirming === payment.id ? (
                    <span key={payment.id} className="charge-sure">
                      <strong>متأكد ما خلصتيش {formatDh(payment.amount, locale)}؟</strong>
                      <button type="button" className="btn-rose" disabled={busyRowId === payment.id} onClick={async () => { await handleVoidPayment(row, payment.id); setConfirming(null); }}>
                        {busyRowId === payment.id ? "…" : "آه، لغي الخلاص"}
                      </button>
                      <button type="button" className="btn-ghost" onClick={() => setConfirming(null)}>لا</button>
                    </span>
                  ) : (
                    <button key={payment.id} type="button" className="btn-ghost" onClick={() => setConfirming(payment.id)}>
                      لغي الخلاص ({formatDh(payment.amount, locale)})
                    </button>
                  ))}
                </div>
              ) : null}

              {manage && editingId === row.id ? (
                <form
                  onSubmit={(e) => handleEditSubmit(e, row)}
                  className="form-grid two"
                  data-testid="charge-edit-form"
                  style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line, #e3e6f0)" }}
                >
                  <label className="field">
                    {m.charges.type}
                    <input
                      value={editDraft.label}
                      onChange={(e) => setEditDraft((d) => ({ ...d, label: e.target.value }))}
                      required
                      disabled={editBusy}
                    />
                  </label>
                  <label className="field">
                    {m.charges.price}
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={editDraft.amount}
                      onChange={(e) => setEditDraft((d) => ({ ...d, amount: e.target.value }))}
                      required
                      disabled={editBusy}
                    />
                  </label>
                  <label className="field">
                    {m.common.category}
                    <select
                      value={editDraft.categoryId}
                      onChange={(e) => setEditDraft((d) => ({ ...d, categoryId: e.target.value }))}
                      required
                      disabled={editBusy}
                    >
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="field">
                    <label htmlFor="edit-charge-day">{"نهار المصروف"}</label>
                    {dayButtons(editDraft.date, date => setEditDraft(d => ({ ...d, date })), editBusy)}
                    <input id="edit-charge-day"
                      type="date"
                      value={editDraft.date}
                      max={today}
                      onChange={(e) => setEditDraft((d) => ({ ...d, date: e.target.value }))}
                      required
                      disabled={editBusy}
                    />
                  </div>
                  <div className="row" style={{ alignItems: "flex-end" }}>
                    <button type="submit" className="btn-rose" disabled={editBusy}>
                      {editBusy ? "كنسجلو…" : m.common.save}
                    </button>
                  </div>
                  {editError ? (
                    <p className="form-err" style={{ gridColumn: "1 / -1" }}>
                      {editError}
                    </p>
                  ) : null}
                </form>
              ) : null}

              {isSettlingThis ? (
                <form
                  onSubmit={(e) => handleSettleSubmit(e, row)}
                  className="form-grid two"
                  style={{
                    marginTop: 12,
                    paddingTop: 12,
                    borderTop: "1px solid var(--line, #e3e6f0)",
                  }}
                >
                  <label className="field">
                    {m.common.amount}
                    <input
                      type="number"
                      name="amount"
                      min={1}
                      max={row.remaining}
                      step={1}
                      value={settleAmount}
                      onChange={(e) => setSettleAmount(e.target.value)}
                      required
                      disabled={settlingBusy}
                    />
                  </label>
                  <label className="field">
                    {m.common.date}
                    <input
                      type="date"
                      name="paid_on"
                      value={settleDate}
                      onChange={(e) => setSettleDate(e.target.value)}
                      required
                      disabled={settlingBusy}
                    />
                  </label>
                  <label className="field">
                    {"الوسيلة"}
                    <select
                      name="method"
                      value={settleMethod}
                      onChange={(e) => setSettleMethod(e.target.value)}
                      disabled={settlingBusy}
                    >
                      <option value="cash">{m.methods.cash}</option>
                      <option value="transfer">{m.methods.transfer}</option>
                      <option value="check">{m.methods.check}</option>
                    </select>
                  </label>
                  <div className="row" style={{ alignItems: "flex-end" }}>
                    <button type="submit" className="btn-rose" disabled={settlingBusy}>
                      {settlingBusy ? "كنسجلو…" : m.common.save}
                    </button>
                  </div>
                  {settleFeedback.error ? (
                    <p className="form-err" style={{ gridColumn: "1 / -1" }}>
                      {settleFeedback.error}
                    </p>
                  ) : null}
                </form>
              ) : null}
            </article>
          );
        })}
      </div>

      {rows.length === 0 ? <p className="muted">{m.charges.empty}</p> : null}
    </>
  );
}
