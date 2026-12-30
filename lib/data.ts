import { moneyTrend, type MoneyTrend } from "@/lib/domain/insights";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeTeacherShares,
  resolveAssignments,
  installmentBalance,
  type InstallmentStatus,
  type ShareLine,
  type SharePolicy,
} from "@/lib/domain/billing";
import { CAISSE_START, computeCaisse, SALARY_CATEGORY_CODE, type CaisseSummary } from "@/lib/domain/caisse";
import { CLASS_SLOTS, freeSubject, mainGroupId, slotById } from "@/lib/domain/class-slots";
import { slotRosters } from "@/lib/domain/slot-roster";
import { splitAmount, activeEnrollmentsForMonth, followUps, monthBalance, type FollowUp, type MonthBalance, type MonthEnrollment, type MonthInstallment } from "@/lib/domain/pay-status";
import { doubleStudents, type DoubleStudent, type PaidRecord } from "@/lib/domain/doubles";
import { dayInMonth, FIRST_MANAGED_MONTH, MONTH_CHOICE_FROM, moneyMonth } from "@/lib/domain/money-month";
import { readPayNote } from "@/lib/domain/pay-kind";
import { nextDue, type NextDue } from "@/lib/domain/next-due";
import { getWorkingMonth, monthChoices } from "@/lib/billing-months";
import { cashBalance, monthResult } from "@/lib/domain/cashflow";
import { attributeRevenue, computeSimpleOverview, overviewCharges, paymentsOfDay, paidCharge, salaryBreakdown, type DailyOverview, type SimpleTeacher } from "@/lib/domain/simple-overview";
import { SUBJECT_NAMES } from "@/lib/domain/subject-names";
import { shortStudents, teacherSheetRows, type SheetRow, type ShortStudent } from "@/lib/domain/teacher-sheet";
import { salariesByTeacher, type SalaryTeacher, type TeacherSalaries } from "@/lib/domain/teacher-salaries";
import {
  currentMonth,
  daysBetween,
  monthEnd,
  OVERDUE_CALL_AFTER_DAYS,
  shiftMonth,
  todayInCasablanca,
} from "@/lib/dates";
import type { Role } from "@/lib/roles";

type Db = SupabaseClient;

function list(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

function paidAmount(payments: { amount_dh: number; voided_at: string | null }[] | null | undefined) {
  return list(payments)
    .filter((payment) => !payment.voided_at)
    .reduce((sum, payment) => sum + payment.amount_dh, 0);
}

const validSum = (rows: any[]) => rows.filter((row) => !row.voided_at).reduce((sum, row) => sum + Number(row.amount_dh), 0);

async function must(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<any> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

/** Toutes les lignes, même au-delà de la limite de 1000 par lecture. */
async function allRows(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const chunk = list(await must(page(from, from + 999)));
    rows.push(...chunk);
    if (chunk.length < 1000) return rows;
  }
}

/** Le mois est-il soldé par ces paiements ? L'administrateur l'a dit (type du paiement) ; avant ce choix, c'est le jour qui comptait. */
const paidInMonth = (row: any): boolean =>
  list(row.payments).some((payment) => !payment.voided_at && payment.amount_dh > 0
    && (readPayNote(payment.notes)?.settles ?? String(payment.paid_on) >= String(row.period_month)));
const isPart = (row: any): boolean =>
  list(row.payments).some((payment) => !payment.voided_at && !["mois", "avance", undefined].includes(readPayNote(payment.notes)?.kind));

const asInstallment = (row: any): MonthInstallment => ({
  due: Number(row.amount_due_dh || 0), paid: paidAmount(row.payments), dueDate: row.due_date as string,
  paidInMonth: paidInMonth(row), part: isPart(row),
});
const asEnrollment = (row: any): MonthEnrollment => ({
  monthly_amount_dh: Number(row.monthly_amount_dh || 0), start_month: row.start_month as string, end_month: (row.end_month as string | null) ?? null,
});
function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  rows.forEach((row) => { const id = key(row); const known = out.get(id); if (known) known.push(row); else out.set(id, [row]); });
  return out;
}

/** Les paiements comptés sur un mois : celui choisi par l'administrateur, pas le jour où l'argent est entré. */
async function monthPayments(db: Db, month: string, columns = "") {
  const read = (narrow: (query: any) => any) => allRows((from, to) =>
    narrow(db.from("payments").select(`id, amount_dh, voided_at, paid_on, installment:installments!inner(period_month)${columns ? `, ${columns}` : ""}`)).order("id").range(from, to));
  const [chosen, entered] = await Promise.all([
    read((query) => query.eq("installment.period_month", month)),
    month <= FIRST_MANAGED_MONTH ? read((query) => query.gte("paid_on", month).lt("paid_on", shiftMonth(month, 1))) : [],
  ]);
  return [...new Map([...chosen, ...entered].map((row) => [row.id as string, row])).values()]
    .filter((row) => moneyMonth(row.paid_on, row.installment.period_month) === month);
}

export type Level = { id: string; code: string; name: string; color: string; sort_order: number };
export type Subject = { id: string; code: string; name: string };
export type Plan = {
  id: string;
  level_id: string;
  name: string;
  kind: "subject" | "pack";
  price_dh: number;
  active: boolean;
  subjects: Subject[];
};

/** Niveaux proposés au centre. */
export const CENTER_LEVEL_CODES = ["3AC", "TCS", "1BAC", "2BAC"] as const;

const REF_TTL_MS = 120_000;
let levelsCache: { data: Level[]; expiresAt: number } | null = null;
let subjectsCache: { data: Subject[]; expiresAt: number } | null = null;
let plansCache: { data: Plan[]; expiresAt: number } | null = null;
let settingsCache: {
  data: { due_day: number; share_policy: SharePolicy; whatsapp: string };
  expiresAt: number;
} | null = null;

export function clearRefCache() {
  levelsCache = null;
  subjectsCache = null;
  plansCache = null;
  settingsCache = null;
}

export async function getLevels(db: Db): Promise<Level[]> {
  if (levelsCache && levelsCache.expiresAt > Date.now()) return levelsCache.data;
  const data = await must(db.from("levels").select("id, code, name, color, sort_order").order("sort_order"));
  const result = list(data).filter((level) =>
    (CENTER_LEVEL_CODES as readonly string[]).includes(level.code as string),
  ) as Level[];
  levelsCache = { data: result, expiresAt: Date.now() + REF_TTL_MS };
  return result;
}

export async function getSubjects(db: Db): Promise<Subject[]> {
  if (subjectsCache && subjectsCache.expiresAt > Date.now()) return subjectsCache.data;
  const data = await must(db.from("subjects").select("id, code, name").order("name"));
  const result = (data ?? []) as Subject[];
  subjectsCache = { data: result, expiresAt: Date.now() + REF_TTL_MS };
  return result;
}

export async function getPlans(db: Db, levelId?: string): Promise<Plan[]> {
  if (!plansCache || plansCache.expiresAt <= Date.now()) {
    const data = await must(
      db
        .from("plans")
        .select("id, level_id, name, kind, price_dh, active, plan_subjects(subject:subjects(id, code, name))")
        .order("price_dh"),
    );
    const all = list(data).map((plan) => ({
      id: plan.id as string,
      level_id: plan.level_id as string,
      name: plan.name as string,
      kind: plan.kind as Plan["kind"],
      price_dh: plan.price_dh as number,
      active: plan.active as boolean,
      subjects: list(plan.plan_subjects).map((row) => row.subject as Subject).filter(Boolean),
    }));
    plansCache = { data: all, expiresAt: Date.now() + REF_TTL_MS };
  }
  return levelId ? plansCache.data.filter((plan) => plan.level_id === levelId) : plansCache.data;
}

export async function getSettings(db: Db): Promise<{
  due_day: number;
  share_policy: SharePolicy;
  whatsapp: string;
}> {
  if (settingsCache && settingsCache.expiresAt > Date.now()) return settingsCache.data;
  const data = await must(db.from("app_settings").select("due_day, share_policy, whatsapp").eq("id", 1).single());
  settingsCache = { data, expiresAt: Date.now() + REF_TTL_MS };
  return data;
}

export type StudentListItem = {
  id: string;
  firstName: string;
  lastName: string;
  hasPhoto: boolean;
  photoPath: string | null;
  status: "active" | "archived";
  enrolledOn: string;
  parentName: string | null;
  parentPhone: string | null;
  level: Level;
  formula: string;
  subjects: string;
  monthly: number;
  paid: number;
  groups: string;
  /** Groupe d'horaire choisi (SVT 2BAC), s'il y en a un. */
  slotId: string | null;
  paymentStatus: InstallmentStatus | "none";
  /** Quand il doit revenir payer. */
  next: NextDue | null;
  /** Il étudie gratuitement dans la classe du propriétaire. */
  free: boolean;
};

export async function listStudents(
  db: Db,
  filters: { q?: string; level?: string; status?: string; month?: string },
): Promise<StudentListItem[]> {
  let query = db
    .from("students")
    .select(
      "id, first_name, last_name, photo_path, status, enrolled_on, parent_name, parent_phone, level:levels(id, code, name, color, sort_order), enrollments(monthly_amount_dh, start_month, end_month, plan:plans(name, plan_subjects(subject:subjects(name)))), group_members(left_on, group_id, group:groups(name, subject:subjects(name)))",
    )
    .order("last_name");
  if (filters.status === "archived" || filters.status === "active") query = query.eq("status", filters.status);
  else query = query.eq("status", "active");
  if (filters.level) query = query.eq("level_id", filters.level);
  const q = filters.q?.trim();
  if (q) {
    const safe = q.replace(/[%*,]/g, "");
    query = query.or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,parent_phone.ilike.%${safe}%`);
  }
  const rows = list(await must(query));
  const month = filters.month ?? await getWorkingMonth();
  const today = todayInCasablanca();
  const ids = rows.map((row) => row.id as string);
  const settings = await getSettings(db);
  const installments = ids.length
    ? await allRows((from, to) => db.from("installments")
        .select("student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)")
        .in("student_id", ids).order("id").range(from, to))
    : [];
  const installmentsByStudent = groupBy(installments, (item) => item.student_id as string);
  return rows.map((row) => {
    const open = activeEnrollmentsForMonth(list(row.enrollments), month);
    const subjectNames = [
      ...new Set(
        open.flatMap((enrollment) =>
          list(enrollment.plan?.plan_subjects)
            .map((item) => item.subject?.name as string)
            .filter(Boolean),
        ),
      ),
    ];
    const groups = list(row.group_members)
      .filter((member) => member.left_on == null)
      .map((member) => member.group?.subject?.name ?? member.group?.name)
      .filter(Boolean)
      .join(" · ");
    const slotId = (list(row.group_members).find((member) => member.left_on == null && slotById(member.group_id))?.group_id as string | undefined) ?? null;
    const level = row.level as Level;
    const freeCode = freeSubject({ levelCode: level.code, enrollments: list(row.enrollments).length, inClass: list(row.group_members).some((member) => member.left_on == null) });
    const monthly = open.reduce((sum, enrollment) => sum + (enrollment.monthly_amount_dh as number), 0);
    const enrolled = list(row.enrollments).map(asEnrollment);
    const own = groupBy(installmentsByStudent.get(row.id as string) ?? [], (item) => item.period_month as string);
    const solve = (when: string) => monthBalance({ month: when, today, installments: (own.get(when) ?? []).map(asInstallment), enrollments: enrolled });
    const { paid, status: paymentStatus } = solve(month);
    return {
      id: row.id as string,
      firstName: row.first_name as string,
      lastName: row.last_name as string,
      hasPhoto: Boolean(row.photo_path),
      photoPath: (row.photo_path as string | null) ?? null,
      status: row.status as StudentListItem["status"],
      enrolledOn: row.enrolled_on as string,
      parentName: row.parent_name as string | null,
      parentPhone: row.parent_phone as string | null,
      level,
      formula: open.map((enrollment) => enrollment.plan?.name).filter(Boolean).join(" · ") || freeCode || "Aucune formule",
      subjects: subjectNames.join(" · ") || freeCode || "—",
      free: Boolean(freeCode),
      monthly,
      paid,
      slotId,
      groups: groups || "Sans groupe",
      paymentStatus,
      next: row.status === "active" ? nextDue([...own.keys()].map((when) => ({ month: when, balance: solve(when) })), enrolled, settings.due_day) : null,
    };
  });
}

/** Photos élèves pour les PDF (JPEG/PNG uniquement). */
export async function loadStudentPhotos(
  db: Db,
  students: { id: string; photoPath: string | null }[],
): Promise<Map<string, { bytes: Uint8Array; kind: "png" | "jpg" }>> {
  const out = new Map<string, { bytes: Uint8Array; kind: "png" | "jpg" }>();
  await Promise.all(
    students.map(async (student) => {
      if (!student.photoPath) return;
      const lower = student.photoPath.toLowerCase();
      if (lower.endsWith(".webp")) return;
      const kind: "png" | "jpg" = lower.endsWith(".png") ? "png" : "jpg";
      const file = await db.storage.from("student-photos").download(student.photoPath);
      if (file.error || !file.data) return;
      const bytes =
        file.data instanceof ArrayBuffer
          ? new Uint8Array(file.data)
          : new Uint8Array(await file.data.arrayBuffer());
      out.set(student.id, { bytes, kind });
    }),
  );
  return out;
}

export type Balance = {
  id: string;
  periodMonth: string;
  dueDate: string;
  amountDue: number;
  paid: number;
  remaining: number;
  overpayment: number;
  status: InstallmentStatus;
  planName: string;
};

export type StudentSubjectDetail = {
  id: string;
  code: string;
  name: string;
};

export type FutureStudentChange = {
  effectiveMonth: string;
  planLabel: string;
  monthlyTotal: number;
  subjects: StudentSubjectDetail[];
  addedSubjects: string[];
  removedSubjects: string[];
};

export type StudentFile = {
  /** Prix normal d'un mois. */
  monthly: number;
  bills: { month: string; left: number; paid: number }[];
  /** Quand il doit revenir payer, et pour quel mois. */
  next: NextDue | null;
  /** Matière suivie gratuitement (classe du propriétaire), sinon null. */
  freeSubject: string | null;
  id: string;
  firstName: string;
  lastName: string;
  hasPhoto: boolean;
  photoPath: string | null;
  status: "active" | "archived";
  enrolledOn: string;
  parentName: string | null;
  parentPhone: string | null;
  studentPhone: string | null;
  notes: string | null;
  level: Level;
  formula: {
    id: string;
    planId: string;
    name: string;
    kind: "subject" | "pack";
    amount: number;
    planPrice: number;
    subjects: string[];
    subjectDetails: StudentSubjectDetail[];
  }[];
  futureChanges: FutureStudentChange[];
  courses: {
    groupId: string;
    name: string;
    subjectId: string;
    subject: string;
    teacher: string;
    weekday: number;
    start: string;
    end: string;
  }[];
  balances: Balance[];
  monthTotals: Record<string, { due: number; paid: number; remaining: number; overpayment: number; discount: number }>;
  payments: {
    id: string;
    amount: number;
    paidOn: string;
    method: string;
    receipt: string;
    voided: boolean;
    notes: string | null;
    planName: string;
    periodMonth: string;
  }[];
};

export async function getStudent(db: Db, id: string, month: string): Promise<StudentFile | null> {
  const row = await must(
    db
      .from("students")
      .select(
        "id, first_name, last_name, photo_path, status, enrolled_on, parent_name, parent_phone, student_phone, notes, level:levels(id, code, name, color, sort_order)",
      )
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) return null;
  const [enrollments, memberships, installments, payments] = await Promise.all([
    must(
      db
        .from("enrollments")
        .select("id, plan_id, monthly_amount_dh, start_month, end_month, created_at, plan:plans(id, name, kind, price_dh, plan_subjects(subject:subjects(id, code, name)))")
        .eq("student_id", id)
        .order("start_month", { ascending: false }),
    ),
    must(
      db
        .from("group_members")
        .select("group:groups(id, name, weekday, start_time, end_time, subject:subjects(id, code, name), teacher:teachers(full_name))")
        .eq("student_id", id)
        .is("left_on", null),
    ),
    must(
      db
        .from("installments")
        .select("id, period_month, due_date, amount_due_dh, enrollment_id, payments(amount_dh, voided_at, paid_on, notes)")
        .eq("student_id", id)
        .order("period_month", { ascending: false }),
    ),
    must(
      db
        .from("payments")
        .select("id, amount_dh, paid_on, method, receipt_number, voided_at, notes, installment:installments(period_month, enrollment_id)")
        .eq("student_id", id)
        .order("created_at", { ascending: false }),
    ),
  ]);
  const today = todayInCasablanca();
  const enrollmentList = list(enrollments);
  const enrollmentName = new Map<string, string>();
  enrollmentList.forEach((enrollment) => {
    enrollmentName.set(enrollment.id as string, enrollment.plan?.name ?? "Formule");
  });

  const openNow = activeEnrollmentsForMonth(enrollmentList, month);

  const mapEnrollment = (enrollment: (typeof enrollmentList)[number]) => {
    const planPrice = Number(enrollment.plan?.price_dh ?? enrollment.monthly_amount_dh) || 0;
    const amount = enrollment.monthly_amount_dh as number;
    const subjectDetails: StudentSubjectDetail[] = list(enrollment.plan?.plan_subjects)
      .map((item) => item.subject)
      .filter(Boolean)
      .map((s) => ({ id: s.id as string, code: s.code as string, name: s.name as string }));
    return {
      id: enrollment.id as string,
      planId: (enrollment.plan_id as string) ?? (enrollment.plan?.id as string) ?? "",
      name: (enrollment.plan?.name as string) ?? "Formule",
      kind: ((enrollment.plan?.kind as string) === "pack" ? "pack" : "subject") as "subject" | "pack",
      amount,
      planPrice,
      subjects: subjectDetails.map((s) => s.name),
      subjectDetails,
    };
  };

  const formula = openNow.map(mapEnrollment);
  const currentSubjectSet = new Set(formula.flatMap((f) => f.subjectDetails.map((s) => s.name)));

  // Group future scheduled enrollments (start_month > currentMonth)
  const futureByMonth = new Map<string, typeof enrollmentList>();
  enrollmentList
    .filter((e) => e.start_month > month)
    .forEach((e) => {
      const m = e.start_month as string;
      const arr = futureByMonth.get(m) ?? [];
      arr.push(e);
      futureByMonth.set(m, arr);
    });

  const futureChanges: FutureStudentChange[] = [...futureByMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([effectiveMonth, items]) => {
      const mapped = items.map(mapEnrollment);
      const uniqueSubjects = new Map<string, StudentSubjectDetail>();
      mapped.forEach((m) => m.subjectDetails.forEach((s) => uniqueSubjects.set(s.id, s)));
      const subjects = [...uniqueSubjects.values()];
      const nextNames = new Set(subjects.map((s) => s.name));
      return {
        effectiveMonth,
        planLabel: mapped.map((m) => m.name).join(" · "),
        monthlyTotal: mapped.reduce((sum, m) => sum + m.amount, 0),
        subjects,
        addedSubjects: [...nextNames].filter((n) => !currentSubjectSet.has(n)),
        removedSubjects: [...currentSubjectSet].filter((n) => !nextNames.has(n)),
      };
    });

  const balances: Balance[] = list(installments).map((installment) => {
    const paid = paidAmount(installment.payments);
    const balance = installmentBalance({
      amountDue: installment.amount_due_dh,
      amountPaid: paid,
      dueDate: installment.due_date,
      today,
    });
    return {
      id: installment.id as string,
      periodMonth: installment.period_month as string,
      dueDate: installment.due_date as string,
      amountDue: installment.amount_due_dh as number,
      paid: balance.paid,
      remaining: balance.remaining,
      overpayment: balance.overpayment,
      status: balance.status,
      planName: enrollmentName.get(installment.enrollment_id as string) ?? "Formule",
    };
  });

  // Aggregate monthly totals (due vs real paid vs remaining vs overpayment)
  const monthTotals: Record<string, { due: number; paid: number; remaining: number; overpayment: number; discount: number }> = {};
  for (const b of balances) {
    const agg = monthTotals[b.periodMonth] ?? { due: 0, paid: 0, remaining: 0, overpayment: 0, discount: 0 };
    agg.due += b.amountDue;
    agg.paid += b.paid;
    monthTotals[b.periodMonth] = agg;
  }
  for (const m of Object.keys(monthTotals)) {
    const agg = monthTotals[m];
    const balance = monthBalance({
      month: m,
      today,
      installments: list(installments).filter((row) => row.period_month === m).map(asInstallment),
      enrollments: enrollmentList.map(asEnrollment),
    });
    agg.due = balance.due;
    agg.remaining = balance.remaining;
    agg.discount = balance.discount;
    agg.overpayment = Math.max(0, balance.paid - balance.due);
  }

  const freeCode = freeSubject({ levelCode: (row.level as Level).code, enrollments: enrollmentList.length, inClass: list(memberships).length > 0 });

  const plans = enrollmentList.map(asEnrollment);
  const months = Object.keys(monthTotals).sort().map((when) => ({
    month: when, balance: monthBalance({ month: when, today, installments: list(installments).filter((item) => item.period_month === when).map(asInstallment), enrollments: plans }),
  }));
  return {
    monthly: openPrice(plans),
    bills: months.map((item) => ({ month: item.month, left: item.balance.remaining, paid: item.balance.paid })),
    next: row.status === "active" ? nextDue(months, plans, (await getSettings(db)).due_day) : null,
    freeSubject: freeCode,
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    hasPhoto: Boolean(row.photo_path),
    photoPath: row.photo_path,
    status: row.status,
    enrolledOn: row.enrolled_on,
    parentName: row.parent_name,
    parentPhone: row.parent_phone,
    studentPhone: (row.student_phone as string | null) ?? null,
    notes: row.notes,
    level: row.level as Level,
    formula,
    futureChanges,
    courses: list(memberships)
      .map((membership) => membership.group)
      .filter(Boolean)
      .map((group) => ({
        groupId: group.id as string,
        name: group.name as string,
        subjectId: (group.subject?.id as string) ?? "",
        subject: group.subject?.name as string,
        teacher: (group.teacher?.full_name as string) ?? "Professeur à désigner",
        weekday: group.weekday as number,
        start: group.start_time as string,
        end: group.end_time as string,
      })),
    balances,
    monthTotals,
    payments: list(payments).map((payment) => ({
      id: payment.id as string,
      amount: payment.amount_dh as number,
      paidOn: payment.paid_on as string,
      method: payment.method as string,
      receipt: payment.receipt_number as string,
      voided: Boolean(payment.voided_at),
      notes: payment.notes as string | null,
      planName: enrollmentName.get(payment.installment?.enrollment_id as string) ?? "Formule",
      periodMonth: (payment.installment?.period_month as string) ?? "",
    })),
  };
}

export async function listLevelGroups(db: Db, levelId: string): Promise<GroupItem[]> {
  const groups = list(
    await must(
      db
        .from("groups")
        .select("id, name, weekday, start_time, end_time, active, level:levels(id, code, name, color, sort_order), subject:subjects(id, code, name), teacher:teachers(id, full_name)")
        .eq("level_id", levelId)
        .eq("active", true)
        .order("weekday")
        .order("start_time"),
    ),
  );
  return groups.filter((group) => !slotById(group.id)).map((group) => ({
    id: group.id as string,
    name: group.name as string,
    weekday: group.weekday as number,
    start: group.start_time as string,
    end: group.end_time as string,
    active: group.active as boolean,
    level: group.level as Level,
    subject: group.subject as Subject,
    teacher: group.teacher ?? null,
    count: 0,
  }));
}

export type GroupItem = {
  id: string;
  name: string;
  weekday: number;
  start: string;
  end: string;
  active: boolean;
  level: Level;
  subject: Subject;
  teacher: { id: string; full_name: string } | null;
  count: number;
};

/** Les groupes d'horaire comptent dans leur groupe principal ; « withSlots » les montre à part (feuille d'absences). */
export async function listGroups(db: Db, withSlots = false): Promise<GroupItem[]> {
  const [groups, members] = await Promise.all([
    must(
      db
        .from("groups")
        .select("id, name, weekday, start_time, end_time, active, level:levels(id, code, name, color, sort_order), subject:subjects(id, code, name), teacher:teachers(id, full_name)")
        .order("name"),
    ),
    must(db.from("group_members").select("group_id").is("left_on", null)),
  ]);
  const counts = new Map<string, number>();
  const refs = list(groups).filter((group) => group.active).map((group) => ({ id: group.id as string, levelCode: group.level?.code as string, subjectCode: group.subject?.code as string }));
  list(members).forEach((member) => {
    const id = withSlots ? (member.group_id as string) : mainGroupId(member.group_id, refs);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  });
  return list(groups).filter((group) => withSlots || !slotById(group.id)).map((group) => ({
    id: group.id as string,
    name: group.name as string,
    weekday: group.weekday as number,
    start: group.start_time as string,
    end: group.end_time as string,
    active: group.active as boolean,
    level: group.level as Level,
    subject: group.subject as Subject,
    teacher: group.teacher as GroupItem["teacher"],
    count: counts.get(group.id) ?? 0,
  }));
}

export type RosterRow = {
  studentId: string;
  firstName: string;
  lastName: string;
  parentPhone: string | null;
  hasPhoto: boolean;
  formula: string;
  status: InstallmentStatus | "none";
  remaining: number;
};

export async function getGroupRoster(db: Db, groupId: string, month: string) {
  const group = (await listGroups(db)).find((item) => item.id === groupId);
  if (!group) return null;
  const members = list(
    await must(
      db
        .from("group_members")
        .select("student:students(id, first_name, last_name, parent_phone, status, photo_path)")
        .eq("group_id", groupId)
        .is("left_on", null),
    ),
  );
  const students = members.map((member) => member.student).filter(Boolean);
  const ids = students.map((student) => student.id as string);
  const installments = ids.length
    ? list(
        await must(
          db
            .from("installments")
            .select("student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)")
            .eq("period_month", month)
            .in("student_id", ids),
        ),
      )
    : [];
  const today = todayInCasablanca();
  const byStudent = groupBy(installments, (row) => row.student_id as string);
  const allFormulas = ids.length
    ? list(
        await must(
          db
            .from("enrollments")
            .select("student_id, monthly_amount_dh, start_month, end_month, plan:plans(name)")
            .in("student_id", ids)
            .lte("start_month", month)
            .or(`end_month.is.null,end_month.gte.${month}`),
        ),
      )
    : [];
  const formulas = [...groupBy(allFormulas, (row) => row.student_id as string).values()]
    .flatMap((rows) => activeEnrollmentsForMonth(rows as { start_month: string; end_month: string | null }[], month) as typeof allFormulas);
  const formulaByStudent = new Map<string, string[]>();
  const enrollmentsByStudent = new Map<
    string,
    { monthly_amount_dh: number; start_month: string; end_month: string | null }[]
  >();
  formulas.forEach((enrollment) => {
    const sid = enrollment.student_id as string;
    const names = formulaByStudent.get(sid) ?? [];
    if (enrollment.plan?.name) names.push(enrollment.plan.name);
    formulaByStudent.set(sid, names);
    const arr = enrollmentsByStudent.get(sid) ?? [];
    arr.push({
      monthly_amount_dh: Number(enrollment.monthly_amount_dh || 0),
      start_month: enrollment.start_month as string,
      end_month: (enrollment.end_month as string | null) ?? null,
    });
    enrollmentsByStudent.set(sid, arr);
  });
  const rows: RosterRow[] = students
    .filter((student) => student.status === "active")
    .map((student) => {
      const balance = monthBalance({
        month,
        today,
        installments: (byStudent.get(student.id) ?? []).map(asInstallment),
        enrollments: enrollmentsByStudent.get(student.id) ?? [],
      });
      return {
        studentId: student.id as string,
        firstName: student.first_name as string,
        lastName: student.last_name as string,
        parentPhone: student.parent_phone as string | null,
        hasPhoto: Boolean(student.photo_path),
        formula: (formulaByStudent.get(student.id) ?? []).join(" · "),
        status: balance.status,
        remaining: balance.remaining,
      };
    })
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr"));
  return { group, rows, month };
}

export type OverdueRow = {
  installmentId: string;
  studentId: string;
  studentName: string;
  levelCode: string;
  levelName: string;
  planName: string;
  periodMonth: string;
  dueDate: string;
  amountDue: number;
  paid: number;
  remaining: number;
  /** Téléphone du parent (ou de l'élève s'il n'y en a pas). */
  phone: string | null;
  /** Téléphone de l'élève. */
  studentPhone: string | null;
  daysLate: number;
  /** Plus de 5 jours : à appeler (risque de quitter le centre). */
  needsCall: boolean;
};

export async function getOverdue(db: Db, month: string | "all", role: Role) {
  const today = todayInCasablanca();
  let query = db
    .from("installments")
    .select("id, student_id, period_month, due_date, amount_due_dh, enrollment_id, payments(amount_dh, voided_at)")
    .lt("due_date", today);
  if (month !== "all") query = query.eq("period_month", month);
  const installments = list(await must(query));
  const rawOpen = installments
    .map((installment) => {
      const balance = installmentBalance({
        amountDue: installment.amount_due_dh,
        amountPaid: paidAmount(installment.payments),
        dueDate: installment.due_date,
        today,
      });
      const daysLate = daysBetween(installment.due_date as string, today);
      return { installment, balance, daysLate };
    })
    // Dès le 1er jour après l'échéance → listé dans les retards / MPI.
    .filter((item) => item.balance.status === "overdue" && item.daysLate >= 1);

  // Reconcile per (student_id, period_month) against active enrollments so reverted subject changes
  // or voided adjustment installments never show phantom overdue balances.
  const openStudentIds = [...new Set(rawOpen.map((item) => item.installment.student_id as string))];
  const openMonths = [...new Set(rawOpen.map((item) => item.installment.period_month as string))];
  const [studentEnrollments, studentMonthInstallments] = openStudentIds.length
    ? await Promise.all([
        must(
          db
            .from("enrollments")
            .select("id, student_id, start_month, end_month, monthly_amount_dh")
            .in("student_id", openStudentIds),
        ),
        must(
          db
            .from("installments")
            .select("student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)")
            .in("student_id", openStudentIds)
            .in("period_month", openMonths),
        ),
      ])
    : [[], []];

  const enrollsByStudent = new Map<string, any[]>();
  for (const e of list(studentEnrollments)) {
    const sid = e.student_id as string;
    const arr = enrollsByStudent.get(sid) ?? [];
    arr.push(e);
    enrollsByStudent.set(sid, arr);
  }
  const monthRows = groupBy(list(studentMonthInstallments), (row) => `${row.student_id as string}:${row.period_month as string}`);
  const reconciledRemainingByKey = new Map<string, number>();
  for (const [key, rows] of monthRows) {
    const [sid, pm] = key.split(":");
    reconciledRemainingByKey.set(key, monthBalance({
      month: pm, today, installments: rows.map(asInstallment), enrollments: (enrollsByStudent.get(sid) ?? []).map(asEnrollment),
    }).remaining);
  }

  const remainingBudget = new Map(reconciledRemainingByKey);
  const open = rawOpen
    .map((item) => {
      const key = `${item.installment.student_id as string}:${item.installment.period_month as string}`;
      const budget = remainingBudget.get(key) ?? 0;
      const effectiveRemaining = Math.min(item.balance.remaining, budget);
      remainingBudget.set(key, Math.max(0, budget - effectiveRemaining));
      return {
        ...item,
        balance: { ...item.balance, remaining: effectiveRemaining },
      };
    })
    .filter((item) => item.balance.remaining > 0);
  const studentIds = [...new Set(open.map((item) => item.installment.student_id as string))];
  const enrollmentIds = [...new Set(open.map((item) => item.installment.enrollment_id as string))];
  const [names, levels, enrollments, phones] = await Promise.all([
    studentIds.length
      ? must(db.from("student_names").select("id, first_name, last_name, level_id, status").in("id", studentIds))
      : Promise.resolve([]),
    getLevels(db),
    enrollmentIds.length
      ? must(db.from("enrollments").select("id, plan:plans(name)").in("id", enrollmentIds))
      : Promise.resolve([]),
    role === "associate" || studentIds.length === 0
      ? Promise.resolve([])
      : must(db.from("students").select("id, parent_phone, student_phone").in("id", studentIds)),
  ]);
  const nameById = new Map(list(names).map((student) => [student.id as string, student]));
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const planByEnrollment = new Map(list(enrollments).map((enrollment) => [enrollment.id as string, enrollment.plan?.name as string]));
  const phoneById = new Map(list(phones).map((student) => [student.id as string, student.parent_phone as string | null]));
  const studentPhoneById = new Map(list(phones).map((student) => [student.id as string, (student.student_phone as string | null) ?? null]));
  const rows: OverdueRow[] = open
    .filter(({ installment }) => {
      const student = nameById.get(installment.student_id);
      return !student || student.status === "active";
    })
    .map(({ installment, balance, daysLate }) => {
      const student = nameById.get(installment.student_id);
      const level = student ? levelById.get(student.level_id) : undefined;
      return {
        installmentId: installment.id as string,
        studentId: installment.student_id as string,
        studentName: student ? `${student.last_name} ${student.first_name}` : "Élève",
        levelCode: level?.code ?? "",
        levelName: level?.name ?? "",
        planName: planByEnrollment.get(installment.enrollment_id) ?? "Formule",
        periodMonth: installment.period_month as string,
        dueDate: installment.due_date as string,
        amountDue: installment.amount_due_dh as number,
        paid: balance.paid,
        remaining: balance.remaining,
        phone: phoneById.get(installment.student_id) ?? studentPhoneById.get(installment.student_id) ?? null,
        studentPhone: studentPhoneById.get(installment.student_id) ?? null,
        daysLate,
        needsCall: daysLate > OVERDUE_CALL_AFTER_DAYS,
      };
    })
    .sort(
      (a, b) =>
        Number(b.needsCall) - Number(a.needsCall) ||
        b.daysLate - a.daysLate ||
        b.remaining - a.remaining ||
        a.studentName.localeCompare(b.studentName, "fr"),
    );
  const followUp = rows.filter((row) => !row.needsCall);
  const toCall = rows.filter((row) => row.needsCall);
  return {
    rows,
    followUp,
    toCall,
    callAfterDays: OVERDUE_CALL_AFTER_DAYS,
    totalDue: rows.reduce((sum, row) => sum + row.amountDue, 0),
    totalPaid: rows.reduce((sum, row) => sum + row.paid, 0),
    totalRemaining: rows.reduce((sum, row) => sum + row.remaining, 0),
  };
}

/** Payé, mais aucun prof pour cette matière : « choices » sont les profs possibles. */
export type WithoutTeacher = {
  studentId: string; name: string; levelCode: string; subjectCode: string; subjectName: string;
  choices: { groupId: string; label: string }[];
};

export type TeacherReport = {
  withoutTeacher: WithoutTeacher[];
  policy: SharePolicy;
  lines: ShareLine[];
  teachers: {
    id: string;
    name: string;
    students: number;
    calculated: number;
    payable: number;
    paid: number;
    remaining: number;
  }[];
  totals: { calculated: number; payable: number; paid: number; remaining: number };
  missing: { levelCode: string; subjectName: string }[];
  payouts: { id: string; teacherId: string; teacherName: string; amount: number; paidOn: string; notes: string | null; voided: boolean }[];
};

export async function getTeacherReport(
  db: Db,
  month: string,
  teacherId?: string,
  /** La vue « student_names » filtre selon le compte connecté ; la clé serveur doit lire « students ». */
  namesFrom: "student_names" | "students" = "student_names",
): Promise<TeacherReport> {
  const end = monthEnd(month);
  const [settings, levels, subjects, rules, monthEnrollments, monthInstallments, members, names, payouts, teachers, groups] =
    await Promise.all([
      getSettings(db),
      getLevels(db),
      getSubjects(db),
      must(db.from("share_rules").select("level_id, subject_id, amount_dh, configured")),
      allRows((a, b) => db.from("enrollments")
          .select("id, student_id, monthly_amount_dh, start_month, end_month, plan:plans(name, level_id, plan_subjects(subject:subjects(code, name)))")
          .lte("start_month", month)
          .or(`end_month.is.null,end_month.gte.${month}`).order("id").range(a, b),
      ),
      allRows((a, b) => db.from("installments")
          .select("id, student_id, enrollment_id, period_month, amount_due_dh, due_date, payments(amount_dh, voided_at, paid_on, notes)")
          .eq("period_month", month).order("id").range(a, b),
      ),
      allRows((a, b) => db.from("group_members")
        .select("id, student_id, group_id")
        .lte("joined_on", end)
        .or(`left_on.is.null,left_on.gte.${month}`).order("id").range(a, b)),
      allRows((a, b) => db.from(namesFrom).select("id, first_name, last_name, status").order("id").range(a, b)),
      must(
        db
          .from("teacher_payouts")
          .select("id, teacher_id, amount_dh, paid_on, notes, voided_at, teacher:teachers(full_name)")
          .eq("period_month", month),
      ),
      must(db.from("teachers").select("id, full_name, phone, active").order("full_name")),
      allRows((a, b) => db.from("groups")
        .select("id, name, level_id, subject:subjects(code), teacher:teachers(id, full_name, active)")
        .eq("active", true).order("id").range(a, b)),
    ]);
  const enrollments = monthEnrollments;
  const installments = monthInstallments;
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  const nameById = new Map(list(names).map((student) => [student.id as string, student]));
  const moneyByEnrollment = new Map<string, { due: number; paid: number }>();
  const monthlyByStudent = groupBy(list(enrollments), (row) => row.student_id as string);
  const paidByStudent = new Map(
    [...groupBy(list(installments), (row) => row.student_id as string)].map(([id, rows]) => [
      id,
      monthBalance({ month, today: todayInCasablanca(), installments: rows.map(asInstallment), enrollments: (monthlyByStudent.get(id) ?? []).map(asEnrollment) }).status === "paid",
    ]),
  );
  list(installments).forEach((installment) => {
    const current = moneyByEnrollment.get(installment.enrollment_id) ?? { due: 0, paid: 0 };
    current.due += installment.amount_due_dh;
    current.paid += paidAmount(installment.payments);
    moneyByEnrollment.set(installment.enrollment_id, current);
  });
  // Matière changée ou retirée ce mois-ci : seule la dernière inscription compte, l'ancien prof n'a plus de part.
  // L'argent déjà versé suit l'élève vers ses matières d'aujourd'hui.
  const currentEnrollments = [...monthlyByStudent.values()].flatMap((rows) => {
    const active = activeEnrollmentsForMonth(rows as { id: string; start_month: string; end_month: string | null; monthly_amount_dh: number }[], month);
    const closed = rows.filter((row) => !active.some((item) => item.id === row.id) && moneyByEnrollment.has(row.id));
    if (closed.length > 0 && active.length > 0) {
      const paid = rows.reduce((sum, row) => sum + (moneyByEnrollment.get(row.id)?.paid ?? 0), 0);
      const prices = active.map((row) => Number(row.monthly_amount_dh));
      const parts = splitAmount(paid, prices);
      active.forEach((row, index) => moneyByEnrollment.set(row.id, { due: prices[index], paid: parts[index] }));
    }
    return active as typeof rows;
  });
  const shareEnrollments = currentEnrollments
    .map((enrollment) => {
      const student = nameById.get(enrollment.student_id);
      if (!student || student.status === "archived") return null;
      const level = levelById.get(enrollment.plan?.level_id);
      const money = moneyByEnrollment.get(enrollment.id) ?? {
        due: enrollment.monthly_amount_dh as number,
        paid: 0,
      };
      return {
        enrollmentId: enrollment.id as string,
        studentId: enrollment.student_id as string,
        studentName: `${student.last_name} ${student.first_name}`,
        levelCode: level?.code ?? "",
        planName: (enrollment.plan?.name as string) ?? "Formule",
        subjects: list(enrollment.plan?.plan_subjects)
          .map((item) => item.subject)
          .filter(Boolean)
          .map((subject) => ({ code: subject.code as string, name: subject.name as string })),
        amountDue: money.due,
        amountPaid: money.paid,
        settled: paidByStudent.get(enrollment.student_id) ?? false,
      };
    })
    .filter((enrollment): enrollment is NonNullable<typeof enrollment> => enrollment != null);

  const candidates = groups.filter(g => !slotById(g.id) && g.teacher?.id && g.teacher.active && g.subject?.code)
    .map(g => ({
      groupId: g.id as string, groupName: g.name as string,
      teacherId: g.teacher.id as string, teacherName: g.teacher.full_name as string,
      subjectCode: g.subject.code as string, levelCode: levelById.get(g.level_id)?.code ?? "",
    }));
  const byGroup = new Map(candidates.map(g => [g.groupId, g]));
  const explicit = members.flatMap(member => {
    // Un groupe d'horaire compte comme le groupe principal : même prof, même paie, même après un changement.
    const group = byGroup.get(mainGroupId(member.group_id, candidates.map(g => ({ ...g, id: g.groupId }))));
    return group ? [{ ...group, studentId: member.student_id as string }] : [];
  });
  const assignments = resolveAssignments(shareEnrollments, explicit, candidates);

  const shareRules = list(rules).map((rule) => ({
    levelCode: levelById.get(rule.level_id)?.code ?? "",
    subjectCode: subjectById.get(rule.subject_id)?.code ?? "",
    amount: rule.amount_dh as number | null,
    configured: rule.configured as boolean,
  }));

  let lines = computeTeacherShares(shareEnrollments, assignments, shareRules, settings.share_policy);
  for (const line of lines) {
    line.studentPaid = paidByStudent.get(line.studentId) ?? false;
  }
  const withoutTeacher = lines.filter((line) => line.unassigned && line.studentPaid).map((line) => ({
    studentId: line.studentId, name: line.studentName, levelCode: line.levelCode, subjectCode: line.subjectCode, subjectName: line.subjectName,
    choices: candidates.filter((group) => group.levelCode === line.levelCode && group.subjectCode === line.subjectCode).map((group, _, all) => ({
      groupId: group.groupId,
      label: all.filter((other) => other.teacherId === group.teacherId).length > 1 ? `${group.teacherName} · ${group.groupName}` : group.teacherName,
    })),
  }));
  if (teacherId) lines = lines.filter((line) => line.teacherId === teacherId);

  const payoutRows = list(payouts).map((payout) => ({
    id: payout.id as string,
    teacherId: payout.teacher_id as string,
    teacherName: (payout.teacher?.full_name as string) ?? "Professeur",
    amount: payout.amount_dh as number,
    paidOn: payout.paid_on as string,
    notes: payout.notes as string | null,
    voided: Boolean(payout.voided_at),
  }));

  const teacherIds = new Set<string>();
  lines.forEach((line) => {
    if (line.teacherId) teacherIds.add(line.teacherId);
  });
  if (teacherId) teacherIds.add(teacherId);
  else list(teachers).forEach((teacher) => teacherIds.add(teacher.id));
  const teacherName = new Map(list(teachers).map((teacher) => [teacher.id as string, teacher.full_name as string]));
  lines.forEach((line) => {
    if (line.teacherId) teacherName.set(line.teacherId, line.teacherName);
  });

  const summaries = [...teacherIds].map((id) => {
    const own = lines.filter((line) => line.teacherId === id);
    const calculated = own.reduce((sum, line) => sum + line.calculated, 0);
    const payable = own.reduce((sum, line) => sum + line.payable, 0);
    const paid = payoutRows
      .filter((payout) => payout.teacherId === id && !payout.voided)
      .reduce((sum, payout) => sum + payout.amount, 0);
    return {
      id,
      name: teacherName.get(id) ?? "Professeur",
      students: new Set(own.map((line) => line.studentId)).size,
      calculated,
      payable,
      paid,
      remaining: Math.max(0, payable - paid),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  const visibleSummaries = teacherId ? summaries.filter((teacher) => teacher.id === teacherId) : summaries.filter((teacher) => teacher.calculated > 0 || teacher.paid > 0);
  const totals = visibleSummaries.reduce(
    (sum, teacher) => ({
      calculated: sum.calculated + teacher.calculated,
      payable: sum.payable + teacher.payable,
      paid: sum.paid + teacher.paid,
      remaining: sum.remaining + teacher.remaining,
    }),
    { calculated: 0, payable: 0, paid: 0, remaining: 0 },
  );
  const missing = lines
    .filter((line) => line.missingRule)
    .map((line) => ({ levelCode: line.levelCode, subjectName: line.subjectName }));
  const uniqueMissing = [...new Map(missing.map((item) => [`${item.levelCode}:${item.subjectName}`, item])).values()];

  return {
    withoutTeacher,
    policy: settings.share_policy,
    lines,
    teachers: visibleSummaries,
    totals,
    missing: uniqueMissing,
    payouts: teacherId ? payoutRows.filter((payout) => payout.teacherId === teacherId) : payoutRows,
  };
}

export async function getDashboard(db: Db, month: string, role: Role) {
  const needsFinance = role !== "secretary";
  const [payments, today, board, countResult, report, cash] = await Promise.all([
    monthPayments(db, month, "receipt_number, method, student_id, created_at")
      .then((rows) => rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))),
    must(db.from("payments").select("amount_dh").is("voided_at", null).eq("paid_on", todayInCasablanca())).then(list),
    getPaymentBoard(db, month, role),
    db.from("student_names").select("id", { count: "exact", head: true }).eq("status", "active"),
    needsFinance ? getTeacherReport(db, month).catch(() => null) : Promise.resolve(null),
    needsFinance ? getCashMovement(db, month, role).catch(() => null) : Promise.resolve(null),
  ]);
  const collectedRows = list(payments).filter((payment) => !payment.voided_at);
  const collected = collectedRows.reduce((sum, payment) => sum + (payment.amount_dh as number), 0);
  const unpaid = [...board.late, ...board.gone, ...board.doubles];
  const recentIds = [...new Set(list(payments).slice(0, 8).map((payment) => payment.student_id as string))];
  const recentNames = recentIds.length
    ? list(await must(db.from("student_names").select("id, first_name, last_name").in("id", recentIds)))
    : [];
  const nameById = new Map(recentNames.map((student) => [student.id as string, `${student.last_name} ${student.first_name}`]));
  const teacherRemaining = report?.totals.remaining ?? 0;
  const teacherCalculated = report?.totals.calculated ?? 0;
  const teacherPaid = cash?.teacherPaid ?? 0;
  const chargesPaid = cash?.chargesPaid ?? 0;
  const chargesRemaining = cash?.chargesRemaining ?? 0;
  return {
    activeStudents: countResult.count ?? 0,
    collected,
    allOverdue: unpaid.reduce((sum, row) => sum + row.remaining, 0),
    overdueStudents: unpaid.length,
    toCallCount: board.gone.length,
    collectedToday: today.reduce((sum, payment) => sum + (payment.amount_dh as number), 0),
    paymentsToday: today.length,
    teacherRemaining,
    teacherCalculated,
    teacherPaid,
    chargesPaid,
    chargesRemaining,
    recent: list(payments).slice(0, 8).map((payment) => ({
      id: payment.id as string,
      student: nameById.get(payment.student_id) ?? "Élève",
      amount: payment.amount_dh as number,
      paidOn: payment.paid_on as string,
      receipt: payment.receipt_number as string,
      method: payment.method as string,
      voided: Boolean(payment.voided_at),
    })),
  };
}

export async function getReceipt(db: Db, paymentId: string) {
  const payment = await must(
    db
      .from("payments")
      .select("id, amount_dh, paid_on, method, receipt_number, voided_at, void_reason, notes, student_id, recorded_by, installment_id")
      .eq("id", paymentId)
      .maybeSingle(),
  );
  if (!payment) return null;
  const [student, installment, cashier, settings] = await Promise.all([
    must(
      db
        .from("students")
        .select("first_name, last_name, level:levels(code, name)")
        .eq("id", payment.student_id)
        .single(),
    ),
    must(
      db
        .from("installments")
        .select("period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes), enrollment:enrollments(plan:plans(name))")
        .eq("id", payment.installment_id)
        .single(),
    ),
    payment.recorded_by
      ? db.rpc("profile_name", { p_id: payment.recorded_by })
      : Promise.resolve({ data: null, error: null }),
    getSettings(db),
  ]);
  const balance = monthBalance({
    month: installment.period_month as string,
    today: todayInCasablanca(),
    installments: [asInstallment(installment)],
    enrollments: [],
  });
  return {
    id: payment.id as string,
    studentId: payment.student_id as string,
    receipt: payment.receipt_number as string,
    amount: payment.amount_dh as number,
    paidOn: payment.paid_on as string,
    method: payment.method as string,
    voided: Boolean(payment.voided_at),
    voidReason: payment.void_reason as string | null,
    notes: payment.notes as string | null,
    student: `${student.last_name} ${student.first_name}`,
    level: (student.level?.code as string) ?? "",
    levelName: (student.level?.name as string) ?? "",
    planName: (installment.enrollment?.plan?.name as string) ?? "Formule",
    periodMonth: installment.period_month as string,
    due: balance.due,
    remaining: balance.remaining,
    status: balance.status === "none" ? "pending" as const : balance.status,
    cashier: typeof cashier.data === "string" && cashier.data ? cashier.data : "Accueil",
    whatsapp: settings.whatsapp,
  };
}

export async function listTeachers(db: Db) {
  return list(await must(db.from("teachers").select("id, full_name, phone, active").order("full_name"))) as {
    id: string;
    full_name: string;
    phone: string | null;
    active: boolean;
  }[];
}

/** Ce que l'écran de paiement doit savoir d'un élève. */
export type StudentBills = {
  id: string;
  name: string;
  levelCode: string;
  label: string;
  /** Prix normal d'un mois. */
  monthly: number;
  /** Les mois déjà créés, avec ce qui reste à payer. */
  bills: { month: string; left: number; paid: number }[];
};

/** Les mois de chaque élève, toutes ses matières ensemble : payés et pas encore payés. */
export async function getStudentBills(db: Db, studentId?: string): Promise<StudentBills[]> {
  const today = todayInCasablanca();
  const [names, levels, installments, enrollments] = await Promise.all([
    must(studentId
      ? db.from("student_names").select("id, first_name, last_name, level_id").eq("id", studentId)
      : db.from("student_names").select("id, first_name, last_name, level_id").eq("status", "active")).then(list),
    getLevels(db),
    allRows((from, to) => {
      const query = db.from("installments").select("student_id, period_month, amount_due_dh, due_date, enrollment:enrollments(plan:plans(name)), payments(amount_dh, voided_at, paid_on, notes)");
      return (studentId ? query.eq("student_id", studentId) : query).order("id").range(from, to);
    }),
    allRows((from, to) => {
      const query = db.from("enrollments").select("student_id, monthly_amount_dh, start_month, end_month");
      return (studentId ? query.eq("student_id", studentId) : query).order("id").range(from, to);
    }),
  ]);
  const levelById = new Map(levels.map((level) => [level.id, level.code]));
  const plansBy = groupBy(enrollments, (row) => row.student_id as string);
  const rowsBy = groupBy(installments, (row) => row.student_id as string);
  return names.map((student) => {
    const months = groupBy(rowsBy.get(student.id) ?? [], (row) => row.period_month as string);
    const plans = (plansBy.get(student.id) ?? []).map(asEnrollment);
    const last = [...months.keys()].sort().at(-1);
    return {
      id: student.id as string,
      name: `${student.last_name} ${student.first_name}`,
      levelCode: levelById.get(student.level_id) ?? "",
      label: [...new Set((last ? months.get(last)! : []).map((row) => row.enrollment?.plan?.name).filter(Boolean))].join(" + "),
      monthly: openPrice(plans),
      bills: [...months].map(([month, rows]) => {
        const balance = monthBalance({ month, today, installments: rows.map(asInstallment), enrollments: plans });
        return { month, left: balance.remaining, paid: balance.paid };
      }).sort((a, b) => a.month.localeCompare(b.month)),
    };
  })
    .filter((row) => row.monthly > 0 || row.bills.some((bill) => bill.left > 0))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Prix d'un mois avec les matières les plus récentes. */
const openPrice = (plans: MonthEnrollment[]) => {
  const open = plans.filter((row) => !row.end_month);
  const start = open.reduce((max, row) => (row.start_month > max ? row.start_month : max), "");
  return open.filter((row) => row.start_month === start).reduce((sum, row) => sum + row.monthly_amount_dh, 0);
};


export type ExpenseStatus = "open" | "partial" | "paid" | "overdue";

export type ExpenseCategory = {
  id: string;
  code: string;
  name: string;
  sort_order: number;
  active: boolean;
};

export type ExpenseItem = {
  id: string;
  label: string;
  categoryId: string;
  categoryCode?: string;
  categoryName: string;
  amountDue: number;
  paid: number;
  remaining: number;
  periodMonth: string;
  dueDate: string;
  notes: string | null;
  attachmentPath: string | null;
  status: ExpenseStatus;
  voided: boolean;
  payments: {
    id: string;
    amount: number;
    paidOn: string;
    method: string;
    notes: string | null;
    voided: boolean;
  }[];
};

function expenseStatus(amountDue: number, paid: number, dueDate: string, today: string): ExpenseStatus {
  const remaining = Math.max(0, amountDue - paid);
  if (remaining <= 0) return "paid";
  if (paid > 0) return today > dueDate ? "overdue" : "partial";
  return today > dueDate ? "overdue" : "open";
}

export async function listExpenseCategories(db: Db): Promise<ExpenseCategory[]> {
  return list(
    await must(db.from("expense_categories").select("id, code, name, sort_order, active").eq("active", true).order("sort_order")),
  ) as ExpenseCategory[];
}

export async function listCenterExpenses(
  db: Db,
  filters: { month?: string; category?: string; status?: string },
): Promise<{ rows: ExpenseItem[]; totals: { due: number; paid: number; remaining: number }; period: string }> {
  const today = todayInCasablanca();
  const month = filters.month && filters.month !== "all" ? filters.month : null;
  let query = db
    .from("center_expenses")
    .select(
      "id, label, category_id, amount_due_dh, period_month, due_date, notes, attachment_path, voided_at, category:expense_categories(code, name), payments:expense_payments(id, amount_dh, paid_on, method, notes, voided_at)",
    )
    .is("voided_at", null)
    .order("due_date", { ascending: false });
  if (month) query = query.eq("period_month", month);
  if (filters.category) query = query.eq("category_id", filters.category);
  const rows = list(await must(query)).map((row) => {
    const payments = list(row.payments).map((payment) => ({
      id: payment.id as string,
      amount: payment.amount_dh as number,
      paidOn: payment.paid_on as string,
      method: payment.method as string,
      notes: payment.notes as string | null,
      voided: Boolean(payment.voided_at),
    }));
    const paid = paidCharge(list(row.payments));
    const amountDue = row.amount_due_dh as number;
    const remaining = Math.max(0, amountDue - paid);
    const status = expenseStatus(amountDue, paid, row.due_date as string, today);
    return {
      id: row.id as string,
      label: row.label as string,
      categoryId: row.category_id as string,
      categoryCode: row.category?.code as string | undefined,
      categoryName: (row.category?.name as string) ?? "Charge",
      amountDue,
      paid,
      remaining,
      periodMonth: row.period_month as string,
      dueDate: row.due_date as string,
      notes: row.notes as string | null,
      attachmentPath: row.attachment_path as string | null,
      status,
      voided: Boolean(row.voided_at),
      payments,
    } satisfies ExpenseItem;
  }).filter((row) => {
    if (!filters.status) return true;
    if (filters.status === "open") return row.status === "open" || row.status === "overdue";
    return row.status === filters.status;
  });
  const totals = rows.reduce(
    (sum, row) => ({
      due: sum.due + row.amountDue,
      paid: sum.paid + row.paid,
      remaining: sum.remaining + row.remaining,
    }),
    { due: 0, paid: 0, remaining: 0 },
  );
  return { rows, totals, period: month ?? "all" };
}

export async function listExpenseAudit(db: Db, limit = 40) {
  return list(
    await must(
      db
        .from("audit_log")
        .select("id, action, entity, entity_id, details, created_at")
        .in("entity", ["center_expenses", "expense_payments", "expense_categories"])
        .order("created_at", { ascending: false })
        .limit(limit),
    ),
  ) as { id: string; action: string; entity: string; entity_id: string | null; details: Record<string, unknown>; created_at: string }[];
}

export type LevelRevenueRow = {
  subjectCode: string;
  subjectName: string;
  gross: number;
  teacherShare: number;
  net: number;
  students: number;
};

export type LevelEnrollmentRate = {
  subjectCode: string;
  subjectName: string;
  enrolled: number;
  notEnrolled: number;
  rate: number;
};

export type LevelOfferCount = {
  label: string;
  kind: "subject" | "pack";
  paidFull: number;
  paidHalf: number;
  total: number;
};

export type LevelRevenueBreakdown = {
  singles: LevelRevenueRow[];
  packs: {
    label: string;
    gross: number;
    net: number;
    rows: LevelRevenueRow[];
  }[];
  totals: { gross: number; teacherShare: number; net: number };
  enrollmentRates: LevelEnrollmentRate[];
  offerCounts: LevelOfferCount[];
  kpis: { students: number; unpaid: number; reductions: number };
};

const SUBJECT_CODE_ORDER = ["MATH", "PC", "SVT", "FR", "HG", "EI", "AR", "ENG", "PHILO", "ECO"];

function subjectSortKey(code: string) {
  const index = SUBJECT_CODE_ORDER.indexOf(code);
  return index >= 0 ? index : 100 + code.charCodeAt(0);
}

/** Section pack fusionnée (PACK 2M / Pack 3M / PACK 5M…) — les combos "MATH + FR" restent ventilés. */
function isPackSectionName(name: string | null | undefined) {
  return /^pack\b/i.test(String(name ?? "").trim());
}

/** Synthèse mensuelle d'un groupe (niveau), style Excel. */
export async function getLevelRevenueBreakdown(
  db: Db,
  levelId: string,
  month: string,
): Promise<LevelRevenueBreakdown> {
  const empty = {
    singles: [] as LevelRevenueRow[],
    packs: [] as LevelRevenueBreakdown["packs"],
    totals: { gross: 0, teacherShare: 0, net: 0 },
    enrollmentRates: [] as LevelEnrollmentRate[],
    offerCounts: [] as LevelOfferCount[],
    kpis: { students: 0, unpaid: 0, reductions: 0 },
  };

  const [students, shareRules, subjects, plans] = await Promise.all([
    must(db.from("students").select("id").eq("level_id", levelId).eq("status", "active")),
    must(db.from("share_rules").select("subject_id, amount_dh, configured").eq("level_id", levelId)),
    getSubjects(db),
    getPlans(db),
  ]);
  const studentIds = list(students).map((row) => row.id as string);
  const levelPlans = plans.filter((plan) => plan.level_id === levelId && plan.active);
  const shareBySubject = new Map(
    list(shareRules).map((rule) => [
      rule.subject_id as string,
      rule.configured ? Number(rule.amount_dh ?? 0) : 0,
    ]),
  );
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  const levelSubjectIds = new Set<string>();
  for (const plan of levelPlans) {
    for (const subject of plan.subjects) levelSubjectIds.add(subject.id);
  }
  for (const subjectId of shareBySubject.keys()) levelSubjectIds.add(subjectId);

  if (studentIds.length === 0) {
    return {
      ...empty,
      singles: [...levelSubjectIds]
        .map((subjectId) => {
          const subject = subjectById.get(subjectId);
          return {
            subjectCode: subject?.code ?? "?",
            subjectName: subject?.name ?? "Matière",
            gross: 0,
            teacherShare: 0,
            net: 0,
            students: 0,
          };
        })
        .sort((a, b) => subjectSortKey(a.subjectCode) - subjectSortKey(b.subjectCode)),
      offerCounts: levelPlans
        .map((plan) => ({
          label: plan.name,
          kind: plan.kind,
          paidFull: 0,
          paidHalf: 0,
          total: 0,
        }))
        .sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label, "fr")),
    };
  }

  const installments = list(
    await must(
      db
        .from("installments")
        .select(
          "student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes), enrollment:enrollments(plan:plans(id, name, kind, price_dh, plan_subjects(subject_id, subject:subjects(id, code, name))))",
        )
        .eq("period_month", month)
        .in("student_id", studentIds),
    ),
  );

  type Acc = { gross: number; students: Set<string> };
  type PackAcc = { label: string; gross: number; subjects: Map<string, Acc> };
  type OfferAcc = { label: string; kind: "subject" | "pack"; paidFull: number; paidHalf: number; total: number };
  const singles = new Map<string, Acc>();
  const packsByPlan = new Map<string, PackAcc>();
  const offers = new Map<string, OfferAcc>();
  const enrolledBySubject = new Map<string, Set<string>>();
  let unpaid = 0;
  let reductions = 0;

  const touch = (map: Map<string, Acc>, subjectId: string) => {
    const current = map.get(subjectId) ?? { gross: 0, students: new Set<string>() };
    map.set(subjectId, current);
    return current;
  };

  for (const subjectId of levelSubjectIds) {
    singles.set(subjectId, { gross: 0, students: new Set() });
    enrolledBySubject.set(subjectId, new Set());
  }
  type SubjectPay = { paidFull: number; paidHalf: number; total: number; dueByStudent: Map<string, { due: number; paid: number }> };
  const subjectPay = new Map<string, SubjectPay>();
  for (const subjectId of levelSubjectIds) {
    subjectPay.set(subjectId, { paidFull: 0, paidHalf: 0, total: 0, dueByStudent: new Map() });
  }
  for (const plan of levelPlans) {
    if (isPackSectionName(plan.name)) {
      offers.set(plan.id, { label: plan.name, kind: "pack", paidFull: 0, paidHalf: 0, total: 0 });
      if (!packsByPlan.has(plan.id)) {
        const subjects = new Map<string, Acc>();
        for (const subject of plan.subjects) subjects.set(subject.id, { gross: 0, students: new Set() });
        packsByPlan.set(plan.id, { label: plan.name, gross: 0, subjects });
      }
    }
  }

  for (const installment of installments) {
    const enrollment = installment.enrollment as {
      plan?: {
        id?: string;
        name?: string;
        kind?: string;
        price_dh?: number;
        plan_subjects?: { subject_id: string; subject?: { id: string; code: string; name: string } }[];
      };
    } | null;
    const plan = enrollment?.plan;
    const planSubjects = list(plan?.plan_subjects)
      .map((row) => row.subject)
      .filter(Boolean) as { id: string; code: string; name: string }[];
    if (!plan?.id || planSubjects.length === 0) continue;

    const paid = paidAmount(installment.payments);
    const due = Number(installment.amount_due_dh ?? 0);
    const amount = paid > 0 ? paid : due;
    const studentId = installment.student_id as string;
    const listPrice = Number(plan.price_dh ?? due);
    if (listPrice > due) reductions += listPrice - due;
    else if (paid > 0 && paid < due) reductions += due - paid;
    if (due > 0 && paid <= 0) unpaid += 1;

    if (isPackSectionName(plan.name)) {
      const offer = offers.get(plan.id) ?? {
        label: plan.name ?? "Pack",
        kind: "pack" as const,
        paidFull: 0,
        paidHalf: 0,
        total: 0,
      };
      offer.total += 1;
      if (paid > 0) offer.paidFull += 1;
      offers.set(plan.id, offer);
    }

    const packSection = isPackSectionName(plan.name);

    for (const subject of planSubjects) {
      if (!enrolledBySubject.has(subject.id)) {
        enrolledBySubject.set(subject.id, new Set());
        levelSubjectIds.add(subject.id);
        singles.set(subject.id, singles.get(subject.id) ?? { gross: 0, students: new Set() });
        subjectPay.set(subject.id, subjectPay.get(subject.id) ?? {
          paidFull: 0,
          paidHalf: 0,
          total: 0,
          dueByStudent: new Map(),
        });
      }
      enrolledBySubject.get(subject.id)!.add(studentId);
      // Table « nombre d'étudiants » : matières hors section Pack + ligne PACK à part
      if (!packSection) {
        const payBucket = subjectPay.get(subject.id)!;
        const current = payBucket.dueByStudent.get(studentId) ?? { due: 0, paid: 0 };
        current.due += due;
        current.paid += paid;
        payBucket.dueByStudent.set(studentId, current);
      }
    }

    if (packSection) {
      const pack = packsByPlan.get(plan.id) ?? {
        label: plan.name ?? "Pack",
        gross: 0,
        subjects: new Map<string, Acc>(),
      };
      pack.gross += amount;
      for (const subject of planSubjects) {
        touch(pack.subjects, subject.id).students.add(studentId);
      }
      packsByPlan.set(plan.id, pack);
      continue;
    }

    const shareEach = amount / planSubjects.length;
    for (const subject of planSubjects) {
      const bucket = touch(singles, subject.id);
      bucket.gross += shareEach;
      bucket.students.add(studentId);
    }
  }

  for (const payBucket of subjectPay.values()) {
    for (const { due, paid } of payBucket.dueByStudent.values()) {
      payBucket.total += 1;
      if (paid > 0 || due <= 0) payBucket.paidFull += 1;
    }
  }

  const toRows = (map: Map<string, Acc>, opts?: { zeroGross?: boolean }): LevelRevenueRow[] =>
    [...map.entries()]
      .map(([subjectId, bucket]) => {
        const subject = subjectById.get(subjectId);
        const shareUnit = shareBySubject.get(subjectId) ?? 0;
        const teacherShare = bucket.students.size * shareUnit;
        const gross = opts?.zeroGross ? 0 : Math.round(bucket.gross);
        return {
          subjectCode: subject?.code ?? "?",
          subjectName: subject?.name ?? "Matière",
          gross,
          teacherShare,
          net: gross - teacherShare,
          students: bucket.students.size,
        };
      })
      .sort((a, b) => subjectSortKey(a.subjectCode) - subjectSortKey(b.subjectCode));

  const singleRows = toRows(singles);
  const packs = [...packsByPlan.values()]
    .map((pack) => {
      const rows = toRows(pack.subjects, { zeroGross: true });
      const packTeacher = rows.reduce((sum, row) => sum + row.teacherShare, 0);
      const gross = Math.round(pack.gross);
      return {
        label: pack.label,
        gross,
        net: gross - packTeacher,
        rows,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "fr"));

  const gross = singleRows.reduce((sum, row) => sum + row.gross, 0) + packs.reduce((sum, pack) => sum + pack.gross, 0);
  const teacherShare =
    singleRows.reduce((sum, row) => sum + row.teacherShare, 0) +
    packs.reduce((sum, pack) => sum + pack.rows.reduce((inner, row) => inner + row.teacherShare, 0), 0);

  const totalStudents = studentIds.length;
  const enrollmentRates: LevelEnrollmentRate[] = [...levelSubjectIds]
    .map((subjectId) => {
      const subject = subjectById.get(subjectId);
      const enrolled = enrolledBySubject.get(subjectId)?.size ?? 0;
      return {
        subjectCode: subject?.code ?? "?",
        subjectName: subject?.name ?? "Matière",
        enrolled,
        notEnrolled: Math.max(0, totalStudents - enrolled),
        rate: totalStudents ? enrolled / totalStudents : 0,
      };
    })
    .sort((a, b) => subjectSortKey(a.subjectCode) - subjectSortKey(b.subjectCode));

  const subjectOfferCounts = [...levelSubjectIds]
    .map((subjectId) => {
      const subject = subjectById.get(subjectId);
      const pay = subjectPay.get(subjectId) ?? { paidFull: 0, paidHalf: 0, total: 0 };
      return {
        label: subject?.name ?? "Matière",
        kind: "subject" as const,
        paidFull: pay.paidFull,
        paidHalf: pay.paidHalf,
        total: pay.total,
        code: subject?.code ?? "?",
      };
    })
    .sort((a, b) => subjectSortKey(a.code) - subjectSortKey(b.code));
  const offerCounts: LevelOfferCount[] = [
    ...subjectOfferCounts.map(({ code: _code, ...row }) => row),
    ...[...offers.values()].sort((a, b) => a.label.localeCompare(b.label, "fr")),
  ];

  return {
    singles: singleRows,
    packs,
    totals: { gross, teacherShare, net: gross - teacherShare },
    enrollmentRates,
    offerCounts,
    kpis: { students: totalStudents, unpaid, reductions: Math.round(reductions) },
  };
}

/** Argent du mois par groupe (niveau) : encaissé / dû / reste. */
const asPaidRecord = (row: any): PaidRecord => ({
  studentId: row.student.id as string,
  name: `${row.student.first_name} ${row.student.last_name}`,
  levelId: (row.student.level?.id as string) ?? "",
  levelCode: (row.student.level?.code as string) ?? "",
  active: row.student.status === "active",
  createdAt: String(row.student.created_at ?? ""),
  paymentId: row.id as string,
  amount: Number(row.amount_dh),
  paidOn: row.paid_on as string,
});

/** Élèves inscrits plusieurs fois et payés plusieurs fois ce mois-ci (administrateur). */
export async function getDoubleStudents(db: Db, month: string): Promise<DoubleStudent[]> {
  const rows = await allRows((from, to) =>
    db.from("payments").select("id, amount_dh, paid_on, student:students(id, first_name, last_name, status, created_at, level:levels(id, code))")
      .is("voided_at", null).gte("paid_on", month).lte("paid_on", monthEnd(month)).order("id").range(from, to));
  return doubleStudents(rows.filter((row) => row.student).map(asPaidRecord));
}

export type NoPhotoStudent = {
  id: string;
  name: string;
  levelCode: string;
  photoPath: null;
  studentPhone: string | null;
  parentPhone: string | null;
  /** Ses profs, pour savoir dans quelle classe le trouver. */
  classes: string[];
};

/** Élèves inscrits sans photo, avec le compte par niveau. Dès que la photo est prise, il sort de la liste. */
export async function getStudentsWithoutPhoto(db: Db) {
  const [levels, students, members] = await Promise.all([
    getLevels(db),
    allRows((from, to) => db.from("students").select("id, first_name, last_name, level_id, photo_path, student_phone, parent_phone").eq("status", "active").order("id").range(from, to)),
    allRows((from, to) => db.from("group_members").select("id, student_id, group:groups(subject:subjects(code, name), teacher:teachers(full_name))").is("left_on", null).order("id").range(from, to)),
  ]);
  const code = new Map(levels.map((level) => [level.id, level.code]));
  const groupsBy = groupBy(members, (row) => row.student_id as string);
  const missing: NoPhotoStudent[] = students
    .filter((row) => !row.photo_path)
    .map((row) => ({
      id: row.id as string,
      name: `${row.last_name} ${row.first_name}`,
      levelCode: code.get(row.level_id as string) ?? "",
      photoPath: null,
      studentPhone: (row.student_phone as string | null) || null,
      parentPhone: (row.parent_phone as string | null) || null,
      classes: [...new Set((groupsBy.get(row.id as string) ?? []).map((item) => {
        const subject = SUBJECT_NAMES[item.group?.subject?.code] ?? item.group?.subject?.name;
        return [subject, item.group?.teacher?.full_name].filter(Boolean).join(" · ");
      }).filter(Boolean))],
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return {
    total: students.length,
    missing,
    levels: levels.map((level) => ({
      code: level.code,
      color: level.color,
      total: students.filter((row) => row.level_id === level.id).length,
      missing: missing.filter((row) => row.levelCode === level.code).length,
    })).filter((level) => level.total > 0),
  };
}

/** Pour la pastille du menu. */
export async function countStudentsWithoutPhoto(db: Db): Promise<number> {
  const { count } = await db.from("students").select("id", { count: "exact", head: true }).eq("status", "active").is("photo_path", null);
  return count ?? 0;
}

export async function getLevelsMonthMoney(db: Db, month: string) {
  const today = todayInCasablanca();
  const [students, installments, enrollments] = await Promise.all([
    must(db.from("students").select("id, level_id").eq("status", "active")).then(list),
    allRows((from, to) => db.from("installments").select("student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)").eq("period_month", month).order("id").range(from, to)),
    allRows((from, to) => db.from("enrollments").select("student_id, monthly_amount_dh, start_month, end_month").lte("start_month", month).or(`end_month.is.null,end_month.gte.${month}`).order("id").range(from, to)),
  ]);
  const installmentsBy = groupBy(installments, (row) => row.student_id as string);
  const enrollmentsBy = groupBy(enrollments, (row) => row.student_id as string);
  const result = new Map<
    string,
    { students: number; due: number; collected: number; remaining: number; paidStudents: number; unpaidStudents: number }
  >();
  students.forEach((student) => {
    const level = result.get(student.level_id) ?? { students: 0, due: 0, collected: 0, remaining: 0, paidStudents: 0, unpaidStudents: 0 };
    result.set(student.level_id, level);
    const balance = monthBalance({
      month,
      today,
      installments: (installmentsBy.get(student.id) ?? []).map(asInstallment),
      enrollments: (enrollmentsBy.get(student.id) ?? []).map(asEnrollment),
    });
    level.students += 1;
    level.due += balance.due;
    level.collected += balance.paid;
    level.remaining += balance.remaining;
    if (balance.due <= 0) return;
    if (balance.remaining > 0) level.unpaidStudents += 1;
    else level.paidStudents += 1;
  });
  return result;
}

export type BoardStudent = FollowUp & {
  id: string;
  name: string;
  levelId: string;
  levelCode: string;
  subjects: string[];
  pack: boolean;
  hasPhoto: boolean;
  photoPath: string | null;
  parentPhone: string | null;
  studentPhone: string | null;
  notes: string | null;
  /** En retard, mais une fiche déjà payée du même niveau porte le même numéro : le nom de cette fiche. */
  samePhone: string | null;
  /** Solde du mois affiché. */
  balance: MonthBalance;
  /** Réduction du mois : prix des matières moins ce qu'il paie. */
  reduction: number;
  payments: { id: string; amount: number; paidOn: string; method: string; receipt: string; kind: string | null }[];
  /** Prix normal d'un mois. */
  monthly: number;
  bills: { month: string; left: number; paid: number }[];
  /** Quand il doit revenir payer, et pour quel mois. */
  next: NextDue | null;
};

/**
 * Les élèves inscrits, rangés une seule fois : ceux qui ont payé le mois demandé, et, au jour
 * d'aujourd'hui, ceux qui sont en retard, ceux qui ne reviennent plus et les fiches en double.
 */
export async function getPaymentBoard(db: Db, month: string, role: Role) {
  const today = todayInCasablanca();
  const [names, levels, contacts, installments, enrollments, settings] = await Promise.all([
    must(db.from("student_names").select("id, first_name, last_name, level_id").eq("status", "active")).then(list),
    getLevels(db),
    role === "associate"
      ? Promise.resolve([] as any[])
      : must(db.from("students").select("id, photo_path, parent_phone, student_phone, notes").eq("status", "active")).then(list),
    allRows((from, to) => db.from("installments").select("student_id, period_month, amount_due_dh, due_date, payments(id, amount_dh, voided_at, paid_on, method, receipt_number, notes)").order("id").range(from, to)),
    allRows((from, to) => db.from("enrollments").select("student_id, monthly_amount_dh, start_month, end_month, plan:plans(name, price_dh, plan_subjects(subject:subjects(code, name)))").order("id").range(from, to)),
    getSettings(db),
  ]);
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const contactById = new Map(contacts.map((row) => [row.id as string, row]));
  const installmentsBy = groupBy(installments, (row) => row.student_id as string);
  const enrollmentsBy = groupBy(enrollments, (row) => row.student_id as string);

  const people = names.map((row) => {
    const id = row.id as string;
    const own = groupBy(installmentsBy.get(id) ?? [], (item) => item.period_month as string);
    const plans = enrollmentsBy.get(id) ?? [];
    const enrolled = plans.map(asEnrollment);
    const solve = (when: string) => monthBalance({ month: when, today, installments: (own.get(when) ?? []).map(asInstallment), enrollments: enrolled });
    const contact = contactById.get(id);
    const active = activeEnrollmentsForMonth(plans as { start_month: string; end_month: string | null; monthly_amount_dh: number; plan?: { name?: string; price_dh?: number; plan_subjects?: unknown } }[], month);
    const balance = solve(month);
    const months = [...own.keys()].sort().map((when) => ({ month: when, balance: solve(when) }));
    return {
      id,
      name: `${row.last_name} ${row.first_name}`,
      levelId: row.level_id as string,
      levelCode: levelById.get(row.level_id)?.code ?? "",
      months,
      monthly: openPrice(enrolled),
      bills: months.map((item) => ({ month: item.month, left: item.balance.remaining, paid: item.balance.paid })),
      next: nextDue(months, enrolled, settings.due_day),
      balance,
      reduction: balance.discount + active.reduce((sum, row) => sum + Math.max(0, Number(row.plan?.price_dh ?? 0) - Number(row.monthly_amount_dh ?? 0)), 0),
      subjects: [...new Set(active.flatMap((row) => list(row.plan?.plan_subjects).map((item) => SUBJECT_NAMES[item.subject?.code] ?? item.subject?.name)).filter(Boolean))] as string[],
      pack: active.some((row) => /^pack\b/i.test(row.plan?.name ?? "")),
      hasPhoto: Boolean(contact?.photo_path),
      photoPath: (contact?.photo_path as string | null) ?? null,
      parentPhone: (contact?.parent_phone as string | null) ?? null,
      studentPhone: (contact?.student_phone as string | null) ?? null,
      notes: (contact?.notes as string | null) || null,
      payments: (own.get(month) ?? []).flatMap((item) => list(item.payments)).filter((payment) => !payment.voided_at)
        .map((payment) => ({ id: payment.id as string, amount: payment.amount_dh as number, paidOn: payment.paid_on as string, method: payment.method as string, receipt: payment.receipt_number as string, kind: (payment.notes as string | null) ?? null }))
        .sort((a, b) => b.paidOn.localeCompare(a.paidOn)),
    };
  });
  const follow = followUps(people.map((person) => ({ ...person, months: person.months.filter((item) => item.month <= month) })), month, OVERDUE_CALL_AFTER_DAYS);
  const all: BoardStudent[] = people
    .map(({ months: _months, ...person }) => ({ ...person, ...follow.get(person.id)!, samePhone: null }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  // Même numéro et même niveau qu'une fiche déjà payée : peut-être le même élève, inscrit deux fois.
  const phones = (row: { parentPhone: string | null; studentPhone: string | null }) => [row.parentPhone, row.studentPhone].map((phone) => (phone ?? "").replace(/\D/g, "").slice(-9)).filter((phone) => phone.length === 9);
  const paidPhones = new Map(all.filter((row) => row.kind === "paid").flatMap((row) => phones(row).map((phone) => [`${row.levelId}|${phone}`, row.name] as const)));
  for (const row of all) {
    if (row.kind === "late" || row.kind === "gone") row.samePhone = phones(row).map((phone) => paidPhones.get(`${row.levelId}|${phone}`)).find(Boolean) ?? null;
  }
  const byDelay = (a: BoardStudent, b: BoardStudent) => b.daysLate - a.daysLate || b.remaining - a.remaining || a.name.localeCompare(b.name, "fr");
  const pick = (kind: FollowUp["kind"]) => all.filter((row) => row.kind === kind).sort(byDelay);
  return {
    levels,
    paid: all.filter((row) => row.balance.due > 0 && row.balance.remaining === 0),
    late: pick("late"),
    gone: pick("gone"),
    doubles: pick("double"),
    waiting: pick("waiting"),
    callAfterDays: OVERDUE_CALL_AFTER_DAYS,
  };
}

/** Encaissements du centre : 12 mois de l'année civile (pour regroupement 1 / 3 / 6 / 12). */
export async function getCollectionsSeries(db: Db, _monthsCount: number, endMonth: string) {
  const year = endMonth.slice(0, 4);
  const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}-01`);
  const byMonth = new Map(await Promise.all(months.map(async (month) => [month, validSum(await monthPayments(db, month))] as const)));
  return [...byMonth.entries()].map(([month, collected]) => ({
    month,
    label: formatMonthShort(month),
    collected,
  }));
}

function formatMonthShort(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndex - 1, 1)));
}

/** Argent reçu sur six mois jusqu'au mois choisi. Une requête par mois, sans limite de lignes. */
export async function getMoneyTrend(db: Db, month: string): Promise<MoneyTrend> {
  const months = [5, 4, 3, 2, 1, 0].map((back) => shiftMonth(month, -back));
  const byMonth = await Promise.all(months.map(async (start) => ({
    month: start,
    rows: (await monthPayments(db, start)).filter((row) => !row.voided_at)
      .map((row) => ({ amount: Number(row.amount_dh), paidOn: dayInMonth(String(row.paid_on), start, monthEnd(start)) })),
  })));
  return moneyTrend(byMonth, todayInCasablanca());
}

export async function getCashMovement(db: Db, month: string, role: Role) {
  const next = shiftMonth(month, 1);
  const [payments, payouts, expensePays, expenses] = await Promise.all([
    monthPayments(db, month),
    role === "secretary"
      ? Promise.resolve([])
      : must(
          db
            .from("teacher_payouts")
            .select("amount_dh, voided_at, paid_on")
            .gte("paid_on", month)
            .lt("paid_on", next),
        ),
    role === "secretary"
      ? Promise.resolve([])
      : must(
          db
            .from("expense_payments")
            .select("amount_dh, voided_at, paid_on")
            .gte("paid_on", month)
            .lt("paid_on", next),
        ),
    role === "secretary"
      ? Promise.resolve(null)
      : listCenterExpenses(db, { month }),
  ]);
  const collected = validSum(payments);
  const teacherPaid = list(payouts).filter((row) => !row.voided_at).reduce((sum, row) => sum + (row.amount_dh as number), 0);
  const chargesPaid = list(expensePays).filter((row) => !row.voided_at).reduce((sum, row) => sum + (row.amount_dh as number), 0);
  const chargesRemaining = expenses?.totals.remaining ?? 0;
  const chargesDue = expenses?.totals.due ?? 0;
  return {
    collected,
    teacherPaid,
    chargesPaid,
    chargesDue,
    chargesRemaining,
    cashBalance: cashBalance(collected, teacherPaid, chargesPaid),
  };
}

/** Profs avec niveaux et matières, pour relier une charge « Salaires profs » au bon prof. */
async function loadSalaryTeachers(db: Db): Promise<SalaryTeacher[]> {
  return list(
    await must(db.from("teachers").select("id, full_name, active, groups(level:levels(code), subject:subjects(name))")),
  ).map((teacher) => ({
    id: teacher.id as string,
    name: teacher.full_name as string,
    active: Boolean(teacher.active),
    groups: list(teacher.groups).map((group) => ({ level: group.level?.code ?? "", subject: group.subject?.name ?? "" })),
  }));
}

/** Charges « Salaires profs » du mois, reliées à leur prof quand le libellé le permet. */
async function salaryChargesOfMonth(db: Db, month: string): Promise<TeacherSalaries & { due: number }> {
  const [teachers, rows] = await Promise.all([
    loadSalaryTeachers(db),
    must(
      db.from("center_expenses")
        .select("label, amount_due_dh, category:expense_categories!inner(code), payments:expense_payments(amount_dh, voided_at)")
        .eq("category.code", SALARY_CATEGORY_CODE)
        .eq("period_month", month)
        .is("voided_at", null),
    ).then(list),
  ]);
  const charges = rows.map((row) => ({ label: row.label as string, amount: paidAmount(row.payments) }));
  return { ...salariesByTeacher(teachers, [], charges), due: rows.reduce((sum, row) => sum + Number(row.amount_due_dh), 0) };
}

/** Salaires réglés via les charges du mois, par prof (évite de payer deux fois). */
export async function getSalaryCharges(db: Db, month: string): Promise<{ byTeacher: Map<string, number>; unassigned: number }> {
  const { rows, unassigned } = await salaryChargesOfMonth(db, month);
  return { byTeacher: new Map(rows.map((row) => [row.id, row.amount])), unassigned };
}

/** Page Caisse : calculée depuis les encaissements, règlements de charges et versements déjà saisis. */
export async function getCaisse(db: Db): Promise<CaisseSummary & { salaries: TeacherSalaries }> {
  const today = todayInCasablanca();
  const [entries, expenses, payouts, teachers] = await Promise.all([
    allRows((from, to) =>
      db.from("payments").select("id, amount_dh, paid_on, student_id").is("voided_at", null)
        .gte("paid_on", CAISSE_START).lte("paid_on", today).order("id").range(from, to),
    ),
    allRows((from, to) =>
      db.from("expense_payments").select("id, amount_dh, paid_on, expense:center_expenses!inner(label, voided_at, category:expense_categories(code))").is("voided_at", null).is("expense.voided_at", null)
        .gte("paid_on", CAISSE_START).lte("paid_on", today).order("id").range(from, to),
    ),
    allRows((from, to) =>
      db.from("teacher_payouts").select("id, teacher_id, amount_dh, paid_on").is("voided_at", null)
        .gte("paid_on", CAISSE_START).lte("paid_on", today).order("id").range(from, to),
    ),
    loadSalaryTeachers(db),
  ]);
  const movement = (row: any) => ({ amount: row.amount_dh as number, paidOn: row.paid_on as string, voided: false });
  const summary = computeCaisse({
    today,
    entries: entries.map((row) => ({ ...movement(row), studentId: row.student_id as string })),
    expenses: expenses.map((row) => ({ ...movement(row), categoryCode: (row.expense?.category?.code as string) ?? null })),
    payouts: payouts.map(movement),
  });
  const inPeriod = (row: any) => row.paid_on >= summary.period.from;
  const salaries = salariesByTeacher(
    teachers,
    payouts.filter(inPeriod).map((row) => ({ teacherId: row.teacher_id as string, amount: row.amount_dh as number })),
    expenses
      .filter((row) => inPeriod(row) && row.expense?.category?.code === SALARY_CATEGORY_CODE)
      .map((row) => ({ label: row.expense.label as string, amount: row.amount_dh as number })),
  );
  return { ...summary, salaries };
}

export async function listRecentPayments(db: Db, filters: { month?: string; q?: string; limit?: number }) {
  const month = filters.month ? filters.month : await getWorkingMonth();
  const rows = (await monthPayments(db, month, "method, receipt_number, student_id, created_at, notes"))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, filters.limit ?? 80);
  const ids = [...new Set(rows.map((row) => row.student_id as string))];
  const names = ids.length
    ? list(await must(db.from("student_names").select("id, first_name, last_name").in("id", ids)))
    : [];
  const nameById = new Map(names.map((student) => [student.id as string, `${student.last_name} ${student.first_name}`]));
  const q = filters.q?.trim().toLowerCase();
  return rows
    .map((row) => ({
      id: row.id as string,
      student: nameById.get(row.student_id) ?? "Élève",
      amount: row.amount_dh as number,
      paidOn: row.paid_on as string,
      method: row.method as string,
      receipt: row.receipt_number as string,
      voided: Boolean(row.voided_at),
      kind: readPayNote(row.notes)?.kind ?? null,
    }))
    .filter((row) => !q || row.student.toLowerCase().includes(q) || row.receipt.toLowerCase().includes(q));
}

export async function getMonthlyStatement(db: Db, month: string, role: Role) {
  const dashboard = await getDashboard(db, month, role);
  const overdue = await getOverdue(db, month, role);
  const payroll = role === "secretary" ? null : await getTeacherReport(db, month);
  const cash = await getCashMovement(db, month, role);
  return { dashboard, overdue, payroll, cash };
}

export async function listAudit(db: Db) {
  return list(
    await must(db.from("audit_log").select("id, action, entity, details, created_at").order("created_at", { ascending: false }).limit(12)),
  ) as { id: string; action: string; entity: string; details: Record<string, unknown>; created_at: string }[];
}

export async function listShareRules(db: Db) {
  const [rules, levels, subjects] = await Promise.all([
    must(db.from("share_rules").select("id, level_id, subject_id, amount_dh, configured")),
    getLevels(db),
    getSubjects(db),
  ]);
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  return list(rules).map((rule) => ({
    id: rule.id as string,
    levelId: rule.level_id as string,
    subjectId: rule.subject_id as string,
    level: levelById.get(rule.level_id),
    subject: subjectById.get(rule.subject_id),
    amount: rule.amount_dh as number | null,
    configured: rule.configured as boolean,
  }));
}

export type TeacherFollowUpLevel = { code: string; name: string; students: number; paid: number };
export type TeacherFollowUpUnpaid = {
  studentId: string;
  name: string;
  parentPhone: string | null;
  level: string;
  subjects: string[];
};
export type TeacherFollowUp = {
  teacherId: string;
  name: string;
  phone: string | null;
  groups: number;
  students: number;
  /** Pour compter une seule fois un élève suivi par plusieurs profs. */
  studentIds: string[];
  paid: number;
  levels: TeacherFollowUpLevel[];
  unpaid: TeacherFollowUpUnpaid[];
};

/** Lecture serveur réservée à requireViewer : détail limité au jour choisi. */
export async function getSimpleOverview(db: Db, day: string, today: string, month: string): Promise<DailyOverview & { short: Record<string, ShortStudent[]> }> {
  const { overview, ...money } = await loadSimpleOverview(db, day, today, month);
  const short = overview.teachers.filter((teacher) => !teacher.isOwner)
    .map((teacher) => [teacher.id, shortStudents(teacherSheetRows({ teacherId: teacher.id, ...money }))] as const);
  return { ...overview, short: Object.fromEntries(short) };
}

/** Les élèves d'un prof ce mois-ci : mêmes données et mêmes règles que la page, pour que les totaux soient identiques. */
export async function getTeacherSheet(db: Db, teacherId: string, today: string, month: string): Promise<{ teacher: SimpleTeacher; rows: SheetRow[] } | null> {
  const { overview, lines, payments, parts } = await loadSimpleOverview(db, today, today, month);
  const teacher = overview.teachers.find((item) => item.id === teacherId);
  return teacher ? { teacher, rows: teacherSheetRows({ teacherId, lines, payments, parts }) } : null;
}

/** Les groupes d'horaire (SVT 2BAC), avec le paiement du mois de chaque élève. */
export async function getSlotRosters(db: Db, month: string): Promise<ReturnType<typeof slotRosters>> {
  const [students, members, enrollments, installments] = await Promise.all([
    allRows((a, b) => db.from("students").select("id, first_name, last_name, student_phone, parent_phone, photo_path, status").order("id").range(a, b)),
    allRows((a, b) => db.from("group_members").select("id, student_id, group_id, joined_on, left_on").in("group_id", CLASS_SLOTS.map((slot) => slot.id)).order("id").range(a, b)),
    allRows((a, b) => db.from("enrollments")
      .select("id, student_id, start_month, end_month, plan:plans(level:levels(code), plan_subjects(subject:subjects(code)))")
      .order("id").range(a, b)),
    allRows((a, b) => db.from("installments").select("id, student_id, period_month, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)").gte("period_month", month).order("id").range(a, b)),
  ]);
  const paying = new Set(enrollments.map((row) => row.student_id as string));
  return slotRosters({
    month,
    free: new Set(members.map((row) => row.student_id as string).filter((id) => !paying.has(id))),
    students: students.map((row) => ({
      id: row.id, name: [row.last_name, row.first_name].filter(Boolean).join(" "), phone: row.student_phone || null, parentPhone: row.parent_phone || null,
      hasPhoto: Boolean(row.photo_path), active: row.status === "active",
    })),
    members: members.map((row) => ({ studentId: row.student_id, groupId: row.group_id, joinedOn: row.joined_on, leftOn: row.left_on })),
    enrollments: enrollments.filter((row) => !row.end_month || row.end_month >= month).map((row) => ({
      studentId: row.student_id, levelCode: row.plan?.level?.code ?? "", startMonth: row.start_month, endMonth: row.end_month,
      subjects: list(row.plan?.plan_subjects).map((item) => item.subject?.code as string).filter(Boolean),
    })),
    installments: installments.map((row) => ({ studentId: row.student_id, month: row.period_month, due: row.amount_due_dh, paid: paidAmount(row.payments), paidInMonth: paidInMonth(row) })),
  });
}

async function loadSimpleOverview(db: Db, day: string, today: string, month: string) {
  const from = day < month ? day : month;
  // Le mois affiché s'arrête à sa fin, même si l'administrateur n'a pas encore ouvert le suivant.
  const monthTo = today < monthEnd(month) ? today : monthEnd(month);
  const columns = "student_id, student:students(id, first_name, last_name, status, created_at, level:levels(id, code, name)), detail:installments(enrollment:enrollments(plan:plans(level:levels(code), plan_subjects(subject:subjects(code)))))";
  const [allMonth, allEntries, expenses, report, salaryCharges, members, plans, levels, students] = await Promise.all([
    monthPayments(db, month, columns).then((rows) => rows.filter((row) => !row.voided_at)),
    allRows((a, b) =>
      db.from("payments")
        .select("id, amount_dh, paid_on, student_id, student:students(id, first_name, last_name, status, created_at, level:levels(id, code, name))")
        .is("voided_at", null).gte("paid_on", from).lte("paid_on", today).order("id").range(a, b),
    ),
    allRows((a, b) =>
      db.from("center_expenses")
        .select("id, label, due_date, category:expense_categories(code), payments:expense_payments(amount_dh, voided_at)")
        .is("voided_at", null).gte("due_date", from).lte("due_date", today).order("id").range(a, b),
    ),
    getTeacherReport(db, month, undefined, "students"),
    salaryChargesOfMonth(db, month),
    allRows((a, b) =>
      db.from("group_members").select("id, student_id, joined_on, left_on, group:groups(teacher_id, level:levels(code), subject:subjects(code))").order("id").range(a, b),
    ),
    getPlans(db),
    getLevels(db),
    allRows((a, b) =>
      db.from("students").select("id, first_name, last_name, level:levels(name)")
        .eq("enrolled_on", day).eq("status", "active").order("last_name").order("id").range(a, b),
    ),
  ]);

  // Un élève inscrit plusieurs fois par erreur ne compte qu'une fois, même avant que l'admin annule les paiements en trop.
  const extras = new Set(doubleStudents([...new Map([...allEntries, ...allMonth].map((row) => [row.id, row])).values()].filter((row) => row.student).map(asPaidRecord)).flatMap((item) => item.extras.flatMap((extra) => extra.paymentIds)));
  const entries = allEntries.filter((row) => !extras.has(row.id));
  const monthEntries = allMonth.filter((row) => !extras.has(row.id));

  const levelCode = new Map(levels.map((level) => [level.id, level.code]));
  const singlePrice = new Map<string, number>();
  plans
    .filter((plan) => plan.kind === "subject" && plan.subjects.length === 1)
    .forEach((plan) => singlePrice.set(`${levelCode.get(plan.level_id)}:${plan.subjects[0].code}`, plan.price_dh));

  const assignments = members.filter((row) => row.group?.teacher_id && row.group?.subject?.code);
  const assigned = new Map(report.lines.map(line => [
    JSON.stringify([line.studentId, line.levelCode, line.subjectCode]), line.teacherId,
  ]));
  const teacherFor = (studentId: string, subject: string, periodMonth: string, level: string) => {
    if (periodMonth === month) return assigned.get(JSON.stringify([studentId, level, subject])) ?? null;
    const end = monthEnd(periodMonth);
    const hit = assignments.find(
      (row) => row.student_id === studentId && row.group.level?.code === level && row.group.subject.code === subject
        && row.joined_on <= end && (!row.left_on || row.left_on >= periodMonth),
    );
    return (hit?.group.teacher_id as string) ?? null;
  };
  const payments = monthEntries.map((row) => ({
      name: [row.student?.last_name, row.student?.first_name].filter(Boolean).join(" "),
      amount: row.amount_dh as number,
      studentId: row.student_id as string,
      levelCode: (row.detail?.enrollment?.plan?.level?.code as string) ?? "",
      subjects: list(row.detail?.enrollment?.plan?.plan_subjects).map((item) => item.subject?.code as string).filter(Boolean),
      periodMonth: (row.installment?.period_month as string) ?? month,
  }));
  const revenue = attributeRevenue({
    payments,
    singlePrice,
    teacherFor,
  });

  const charges = new Map(salaryCharges.rows.map((row) => [row.id, row.amount]));
  const names = new Map(list(await must(db.from("teachers").select("id, full_name"))).map((row) => [row.id as string, row.full_name as string]));
  const ids = new Set<string>([...revenue.byTeacher.keys(), ...charges.keys()]);
  report.lines.forEach((line) => line.teacherId && ids.add(line.teacherId));
  report.payouts.forEach((payout) => !payout.voided && ids.add(payout.teacherId));

  const teachers = [...ids].map((id) => {
    const own = report.lines.filter((line) => line.teacherId === id);
    const byStudent = new Map<string, boolean>();
    own.forEach((line) => {
      const paid = line.studentPaid ?? (line.amountDue > 0 && line.amountPaid >= line.amountDue);
      byStudent.set(line.studentId, (byStudent.get(line.studentId) ?? true) && paid);
    });
    const payouts = report.payouts.filter((payout) => payout.teacherId === id && !payout.voided).reduce((sum, payout) => sum + payout.amount, 0);
    return {
      id,
      name: names.get(id) ?? own[0]?.teacherName ?? "أستاذ",
      students: byStudent.size,
      paidStudents: [...byStudent.values()].filter(Boolean).length,
      revenue: revenue.byTeacher.get(id) ?? 0,
      salary: own.reduce((sum, line) => sum + line.payable, 0),
      paidOut: payouts + (charges.get(id) ?? 0),
      salaryParts: salaryBreakdown(own),
      rates: [...new Set(own.map((line) => line.calculated))].sort((a, b) => b - a),
    };
  });

  const movements = overviewCharges(expenses);
  const overview = computeSimpleOverview({
    day,
    month,
    monthTo,
    entries: entries.map((row) => ({ amount: row.amount_dh as number, paidOn: row.paid_on as string })),
    monthIncome: validSum(monthEntries),
    expenses: movements,
    teachers,
    unattributed: revenue.unattributed,
    unassignedSalaries: salaryCharges.unassigned,
    missingRules: [...new Set([
      ...report.missing.map(item => `${item.levelCode} ${item.subjectName}`),
      ...report.lines.filter(line => line.unassigned).map(line => `${line.levelCode} ${line.subjectName} (الأستاذ ما تحددش)`),
    ])],
  });
  const daily: DailyOverview = {
    ...overview,
    dailyPayments: paymentsOfDay(entries.map((row) => ({
      studentId: row.student_id as string,
      name: [row.student?.first_name, row.student?.last_name].filter(Boolean).join(" "),
      level: (row.student?.level?.name as string) ?? "",
      amount: row.amount_dh as number,
      paidOn: row.paid_on as string,
    })), day),
    dailyCharges: movements.filter((row) => row.paidOn === day).map(({ label, amount, paidOn }) => ({ label, amount, date: paidOn })),
    registrations: students.map((student) => ({
      name: [student.first_name, student.last_name].filter(Boolean).join(" "),
      level: student.level?.name ?? "",
    })),
  };
  return { overview: daily, lines: report.lines, payments, parts: revenue.parts };
}

export async function getTeacherFollowUp(db: Db, month: string): Promise<TeacherFollowUp[]> {
  const [teachers, groups, members] = await Promise.all([
    must(db.from("teachers").select("id, full_name, phone, active").order("full_name")),
    must(
      db
        .from("groups")
        .select("id, teacher_id, active, level:levels(code, name, sort_order), subject:subjects(name)")
        .eq("active", true),
    ),
    must(
      db
        .from("group_members")
        .select("group_id, student:students(id, first_name, last_name, parent_phone, status)")
        .is("left_on", null),
    ),
  ]);

  const groupList = list(groups).filter((group) => group.teacher_id);
  const groupById = new Map(groupList.map((group) => [group.id as string, group]));
  const activeMembers = list(members).filter(
    (member) => member.student && member.student.status === "active" && groupById.has(member.group_id),
  );
  const studentIds = [...new Set(activeMembers.map((member) => member.student.id as string))];

  const installments = studentIds.length
    ? list(
        await must(
          db
            .from("installments")
            .select("student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)")
            .eq("period_month", month)
            .in("student_id", studentIds),
        ),
      )
    : [];

  const rowsBy = groupBy(installments, (row) => row.student_id as string);
  const isPaid = (studentId: string) =>
    monthBalance({ month, today: todayInCasablanca(), installments: (rowsBy.get(studentId) ?? []).map(asInstallment), enrollments: [] }).status === "paid";

  const result: TeacherFollowUp[] = [];
  list(teachers).forEach((teacher) => {
    const teacherGroups = groupList.filter((group) => group.teacher_id === teacher.id);
    if (teacherGroups.length === 0) return;
    const teacherGroupIds = new Set(teacherGroups.map((group) => group.id as string));

    const studentSubjects = new Map<string, { student: any; subjects: Set<string>; level: string }>();
    const levelStudents = new Map<string, { code: string; name: string; students: Set<string> }>();
    activeMembers.forEach((member) => {
      if (!teacherGroupIds.has(member.group_id)) return;
      const group = groupById.get(member.group_id);
      const studentId = member.student.id as string;
      const levelCode = (group?.level?.code as string) ?? "";
      const entry = studentSubjects.get(studentId) ?? { student: member.student, subjects: new Set<string>(), level: levelCode };
      if (group?.subject?.name) entry.subjects.add(group.subject.name as string);
      studentSubjects.set(studentId, entry);

      const level = levelStudents.get(levelCode) ?? {
        code: levelCode,
        name: (group?.level?.name as string) ?? levelCode,
        students: new Set<string>(),
      };
      level.students.add(studentId);
      levelStudents.set(levelCode, level);
    });

    const unpaid: TeacherFollowUpUnpaid[] = [];
    let paidCount = 0;
    studentSubjects.forEach((entry, studentId) => {
      if (isPaid(studentId)) {
        paidCount += 1;
        return;
      }
      unpaid.push({
        studentId,
        name: `${entry.student.first_name} ${entry.student.last_name}`,
        parentPhone: (entry.student.parent_phone as string | null) ?? null,
        level: entry.level,
        subjects: [...entry.subjects].sort(),
      });
    });
    unpaid.sort((a, b) => a.name.localeCompare(b.name, "fr"));

    const levels: TeacherFollowUpLevel[] = [...levelStudents.values()]
      .map((level) => ({
        code: level.code,
        name: level.name,
        students: level.students.size,
        paid: [...level.students].filter((id) => isPaid(id)).length,
      }))
      .sort((a, b) => a.code.localeCompare(b.code, "fr"));

    result.push({
      teacherId: teacher.id as string,
      name: teacher.full_name as string,
      phone: (teacher.phone as string | null) ?? null,
      groups: teacherGroups.length,
      students: studentSubjects.size,
      studentIds: [...studentSubjects.keys()],
      paid: paidCount,
      levels,
      unpaid,
    });
  });
  return result;
}

/** Chiffres clés du mois pour l'administrateur (tableau de bord). */
export type MonthKpis = {
  recettes: number;
  salaires: number;
  charges: number;
  net: number;
  elevesPayes: number;
};

async function paidStudentsCount(db: Db, month: string): Promise<number> {
  const rows = await allRows((from, to) => db.from("installments").select("student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)").eq("period_month", month).order("id").range(from, to));
  const today = todayInCasablanca();
  return [...groupBy(rows, (row) => row.student_id as string).values()]
    .map((items) => monthBalance({ month, today, installments: items.map(asInstallment), enrollments: [] }))
    .filter((balance) => balance.due > 0 && balance.remaining === 0).length;
}

export async function getMonthKpis(db: Db, month: string, role: Role): Promise<MonthKpis> {
  const [cash, report, elevesPayes, salaryCharges] = await Promise.all([
    getCashMovement(db, month, role),
    getTeacherReport(db, month).catch(() => null),
    paidStudentsCount(db, month),
    salaryChargesOfMonth(db, month),
  ]);
  return {
    ...monthResult({
      collected: cash.collected,
      salaries: report?.totals.calculated ?? 0,
      allCharges: cash.chargesDue,
      salaryCharges: salaryCharges.due,
      unassignedSalaries: salaryCharges.unassigned,
    }),
    elevesPayes,
  };
}

export type MonthReviewRow = {
  id: string;
  name: string;
  levelCode: string;
  /** Le jour où il est entré ou a payé. */
  day: string;
  /** Mois où il est compté maintenant. */
  month: string;
  paid: number;
  /** Mois proposés : le mois où il est entré, et le suivant. */
  choices: string[];
  /** Coché d'avance : le mois où il est entré, sauf ceux du dernier jour, comptés sur le suivant. */
  suggested: string;
};

/** Entrés à la fin du mois avant que l'administrateur choisisse lui-même : leur argent était compté tout seul sur le mois suivant. */
export async function getMonthReview(db: Db): Promise<MonthReviewRow[]> {
  const entered = FIRST_MANAGED_MONTH;
  const month = shiftMonth(entered, 1);
  const [bills, chosen, levels] = await Promise.all([
    allRows((from, to) => db.from("installments")
      .select("id, student_id, enrollment_id, enrollment:enrollments(start_month, effective_on), student:students!inner(first_name, last_name, status, enrolled_on, level_id), payments(amount_dh, voided_at, paid_on, notes)")
      .eq("period_month", month).eq("student.status", "active").order("id").range(from, to)),
    allRows((from, to) => db.from("audit_log").select("entity_id").in("action", ["billing_month_chosen", "billing_month_moved"]).order("id").range(from, to)),
    getLevels(db),
  ]);
  const before = await allRows((from, to) => db.from("installments").select("id, student_id, enrollment_id").eq("period_month", entered).order("id").range(from, to));
  const known = new Set(chosen.map((row) => row.entity_id as string));
  const same = new Set(before.map((row) => row.enrollment_id as string));
  const code = new Map(levels.map((level) => [level.id, level.code]));
  return [...groupBy(bills, (row) => row.student_id as string)].flatMap(([id, rows]): MonthReviewRow[] => {
    if (known.has(id)) return [];
    const given = rows.flatMap((row) => list(row.payments)).filter((pay) => !pay.voided_at && pay.paid_on >= entered && pay.paid_on < month && !readPayNote(pay.notes));
    const student = rows[0].student;
    const late = rows.some((row) => row.enrollment?.start_month === month && row.enrollment.effective_on >= entered && row.enrollment.effective_on < month);
    if (given.length === 0 && !(late && student.enrolled_on >= entered && rows.every((row) => paidAmount(row.payments) === 0))) return [];
    const day = [...given.map((pay) => pay.paid_on as string), ...(given.length === 0 ? [student.enrolled_on as string] : [])].sort()[0];
    // Déjà facturé en décembre avec les mêmes matières : il a vraiment payé janvier en avance.
    if (rows.some((row) => same.has(row.enrollment_id))) return [];
    return [{
      id, name: `${student.last_name} ${student.first_name}`, levelCode: code.get(student.level_id) ?? "", day, month,
      paid: given.reduce((sum, pay) => sum + Number(pay.amount_dh), 0),
      choices: [entered, month],
      suggested: day >= MONTH_CHOICE_FROM ? month : entered,
    }];
  }).sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name, "fr"));
}

/** Tout l'argent compté sur un mois. */
export async function monthIncome(db: Db, month: string): Promise<number> {
  return validSum(await monthPayments(db, month));
}

export type EnteredRow = {
  id: string;
  name: string;
  levelCode: string;
  photo: string | null;
  isNew: boolean;
  /** Ce qu'il a donné aujourd'hui, et les mois où cet argent est compté. */
  given: number;
  months: string[];
  /** Mois proposés : le mois ouvert et le suivant. */
  choices: string[];
  next: NextDue | null;
  free: boolean;
};

/** Les élèves inscrits aujourd'hui ou qui ont payé aujourd'hui, avec leur mois et leur prochain paiement. */
export async function getEnteredToday(db: Db): Promise<EnteredRow[]> {
  const today = todayInCasablanca();
  const [given, fresh, working, settings, levels] = await Promise.all([
    allRows((from, to) => db.from("payments").select("id, student_id, amount_dh, installment:installments(period_month)").eq("paid_on", today).is("voided_at", null).order("id").range(from, to)),
    allRows((from, to) => db.from("students").select("id").eq("status", "active").eq("enrolled_on", today).order("id").range(from, to)),
    getWorkingMonth(), getSettings(db), getLevels(db),
  ]);
  const ids = [...new Set([...fresh.map((row) => row.id as string), ...given.map((row) => row.student_id as string)])];
  if (ids.length === 0) return [];
  const [students, enrollments, installments] = await Promise.all([
    allRows((from, to) => db.from("students").select("id, first_name, last_name, level_id, enrolled_on, photo_path").eq("status", "active").in("id", ids).order("id").range(from, to)),
    allRows((from, to) => db.from("enrollments").select("id, student_id, monthly_amount_dh, start_month, end_month").in("student_id", ids).order("id").range(from, to)),
    allRows((from, to) => db.from("installments").select("student_id, period_month, due_date, amount_due_dh, payments(amount_dh, voided_at, paid_on, notes)").in("student_id", ids).order("id").range(from, to)),
  ]);
  // Juste après « بدا شهر 1 », le mois d'après n'est pas encore ouvert : on propose le mois d'avant.
  const open = monthChoices(working);
  const offered = open.includes(shiftMonth(working, 1)) ? [working, shiftMonth(working, 1)] : [shiftMonth(working, -1), working];
  const code = new Map(levels.map((level) => [level.id, level.code]));
  const givenBy = groupBy(given, (row) => row.student_id as string);
  const plansBy = groupBy(enrollments, (row) => row.student_id as string);
  const billsBy = groupBy(installments, (row) => row.student_id as string);
  return students.map((student): EnteredRow => {
    const id = student.id as string;
    const plans = (plansBy.get(id) ?? []).map(asEnrollment);
    const bills = [...groupBy(billsBy.get(id) ?? [], (row) => row.period_month as string)].sort(([a], [b]) => a.localeCompare(b));
    const paid = givenBy.get(id) ?? [];
    const counted = [...new Set(paid.map((row) => row.installment?.period_month as string).filter(Boolean))].sort();
    const months = counted.length > 0 ? counted : bills.slice(0, 1).map(([month]) => month);
    return {
      id, name: `${student.last_name} ${student.first_name}`, levelCode: code.get(student.level_id) ?? "",
      photo: (student.photo_path as string | null) ?? null,
      isNew: student.enrolled_on === today,
      given: paid.reduce((sum, row) => sum + Number(row.amount_dh), 0),
      months,
      choices: [...new Set([...offered, ...months])].sort(),
      next: nextDue(bills.map(([month, rows]) => ({ month, balance: monthBalance({ month, today, installments: rows.map(asInstallment), enrollments: plans }) })), plans, settings.due_day),
      free: plans.length === 0,
    };
  }).sort((a, b) => Number(b.isNew) - Number(a.isNew) || a.name.localeCompare(b.name, "fr"));
}
