import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeTeacherShares,
  installmentBalance,
  type InstallmentStatus,
  type ShareLine,
  type SharePolicy,
} from "@/lib/domain/billing";
import { currentMonth, monthEnd, shiftMonth, todayInCasablanca } from "@/lib/dates";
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

async function must(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<any> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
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

export async function getLevels(db: Db): Promise<Level[]> {
  const data = await must(db.from("levels").select("id, code, name, color, sort_order").order("sort_order"));
  return data ?? [];
}

export async function getSubjects(db: Db): Promise<Subject[]> {
  const data = await must(db.from("subjects").select("id, code, name").order("name"));
  return data ?? [];
}

export async function getPlans(db: Db): Promise<Plan[]> {
  const data = await must(
    db
      .from("plans")
      .select("id, level_id, name, kind, price_dh, active, plan_subjects(subject:subjects(id, code, name))")
      .order("price_dh"),
  );
  return list(data).map((plan) => ({
    id: plan.id as string,
    level_id: plan.level_id as string,
    name: plan.name as string,
    kind: plan.kind as Plan["kind"],
    price_dh: plan.price_dh as number,
    active: plan.active as boolean,
    subjects: list(plan.plan_subjects).map((row) => row.subject as Subject).filter(Boolean),
  }));
}

export async function getSettings(db: Db): Promise<{
  due_day: number;
  share_policy: SharePolicy;
  whatsapp: string;
}> {
  const data = await must(db.from("app_settings").select("due_day, share_policy, whatsapp").eq("id", 1).single());
  return data;
}

export type StudentListItem = {
  id: string;
  firstName: string;
  lastName: string;
  hasPhoto: boolean;
  status: "active" | "archived";
  enrolledOn: string;
  parentName: string | null;
  parentPhone: string | null;
  level: Level;
  formula: string;
  monthly: number;
};

export async function listStudents(
  db: Db,
  filters: { q?: string; level?: string; status?: string },
): Promise<StudentListItem[]> {
  let query = db
    .from("students")
    .select(
      "id, first_name, last_name, photo_path, status, enrolled_on, parent_name, parent_phone, level:levels(id, code, name, color, sort_order), enrollments(monthly_amount_dh, start_month, end_month, plan:plans(name))",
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
  const month = currentMonth();
  return rows.map((row) => {
    const open = list(row.enrollments).filter(
      (enrollment) =>
        enrollment.start_month <= month &&
        (enrollment.end_month == null || enrollment.end_month >= month),
    );
    const level = row.level as Level;
    return {
      id: row.id as string,
      firstName: row.first_name as string,
      lastName: row.last_name as string,
      hasPhoto: Boolean(row.photo_path),
      status: row.status as StudentListItem["status"],
      enrolledOn: row.enrolled_on as string,
      parentName: row.parent_name as string | null,
      parentPhone: row.parent_phone as string | null,
      level,
      formula: open.map((enrollment) => enrollment.plan?.name).filter(Boolean).join(" · ") || "Aucune formule",
      monthly: open.reduce((sum, enrollment) => sum + (enrollment.monthly_amount_dh as number), 0),
    };
  });
}

export type Balance = {
  id: string;
  periodMonth: string;
  dueDate: string;
  amountDue: number;
  paid: number;
  remaining: number;
  status: InstallmentStatus;
  planName: string;
};

export type StudentFile = {
  id: string;
  firstName: string;
  lastName: string;
  hasPhoto: boolean;
  photoPath: string | null;
  status: "active" | "archived";
  enrolledOn: string;
  parentName: string | null;
  parentPhone: string | null;
  notes: string | null;
  level: Level;
  formula: { id: string; name: string; amount: number; subjects: string[] }[];
  courses: {
    groupId: string;
    name: string;
    subject: string;
    teacher: string;
    weekday: number;
    start: string;
    end: string;
  }[];
  balances: Balance[];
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

export async function getStudent(db: Db, id: string): Promise<StudentFile | null> {
  const row = await must(
    db
      .from("students")
      .select(
        "id, first_name, last_name, photo_path, status, enrolled_on, parent_name, parent_phone, notes, level:levels(id, code, name, color, sort_order)",
      )
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) return null;
  const [enrollments, memberships, installments, payments] = await Promise.all([
    must(
      db
        .from("enrollments")
        .select("id, monthly_amount_dh, start_month, end_month, plan:plans(id, name, plan_subjects(subject:subjects(name)))")
        .eq("student_id", id)
        .order("start_month", { ascending: false }),
    ),
    must(
      db
        .from("group_members")
        .select("group:groups(id, name, weekday, start_time, end_time, subject:subjects(name), teacher:teachers(full_name))")
        .eq("student_id", id)
        .is("left_on", null),
    ),
    must(
      db
        .from("installments")
        .select("id, period_month, due_date, amount_due_dh, enrollment_id, payments(amount_dh, voided_at)")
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
  const month = currentMonth();
  const today = todayInCasablanca();
  const enrollmentName = new Map<string, string>();
  const formula = list(enrollments)
    .filter((enrollment) => enrollment.start_month <= month && (enrollment.end_month == null || enrollment.end_month >= month))
    .map((enrollment) => {
      enrollmentName.set(enrollment.id as string, enrollment.plan?.name ?? "Formule");
      return {
        id: enrollment.id as string,
        name: (enrollment.plan?.name as string) ?? "Formule",
        amount: enrollment.monthly_amount_dh as number,
        subjects: list(enrollment.plan?.plan_subjects).map((item) => item.subject?.name as string).filter(Boolean),
      };
    });
  list(enrollments).forEach((enrollment) => {
    enrollmentName.set(enrollment.id as string, enrollment.plan?.name ?? "Formule");
  });

  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    hasPhoto: Boolean(row.photo_path),
    photoPath: row.photo_path,
    status: row.status,
    enrolledOn: row.enrolled_on,
    parentName: row.parent_name,
    parentPhone: row.parent_phone,
    notes: row.notes,
    level: row.level as Level,
    formula,
    courses: list(memberships)
      .map((membership) => membership.group)
      .filter(Boolean)
      .map((group) => ({
        groupId: group.id as string,
        name: group.name as string,
        subject: group.subject?.name as string,
        teacher: (group.teacher?.full_name as string) ?? "Professeur à désigner",
        weekday: group.weekday as number,
        start: group.start_time as string,
        end: group.end_time as string,
      })),
    balances: list(installments).map((installment) => {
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
        status: balance.status,
        planName: enrollmentName.get(installment.enrollment_id as string) ?? "Formule",
      };
    }),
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

export async function listGroups(db: Db): Promise<GroupItem[]> {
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
  list(members).forEach((member) => {
    counts.set(member.group_id, (counts.get(member.group_id) ?? 0) + 1);
  });
  return list(groups).map((group) => ({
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
        .select("student:students(id, first_name, last_name, parent_phone, status)")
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
            .select("student_id, amount_due_dh, due_date, payments(amount_dh, voided_at)")
            .eq("period_month", month)
            .in("student_id", ids),
        ),
      )
    : [];
  const today = todayInCasablanca();
  const byStudent = new Map<string, { due: number; paid: number; dueDate: string }>();
  installments.forEach((installment) => {
    const current = byStudent.get(installment.student_id) ?? { due: 0, paid: 0, dueDate: installment.due_date };
    current.due += installment.amount_due_dh;
    current.paid += paidAmount(installment.payments);
    byStudent.set(installment.student_id, current);
  });
  const formulas = ids.length
    ? list(
        await must(
          db
            .from("enrollments")
            .select("student_id, plan:plans(name)")
            .in("student_id", ids)
            .lte("start_month", month)
            .or(`end_month.is.null,end_month.gte.${month}`),
        ),
      )
    : [];
  const formulaByStudent = new Map<string, string[]>();
  formulas.forEach((enrollment) => {
    const names = formulaByStudent.get(enrollment.student_id) ?? [];
    if (enrollment.plan?.name) names.push(enrollment.plan.name);
    formulaByStudent.set(enrollment.student_id, names);
  });
  const rows: RosterRow[] = students
    .filter((student) => student.status === "active")
    .map((student) => {
      const money = byStudent.get(student.id);
      if (!money) {
        return {
          studentId: student.id as string,
          firstName: student.first_name as string,
          lastName: student.last_name as string,
          parentPhone: student.parent_phone as string | null,
          formula: (formulaByStudent.get(student.id) ?? []).join(" · "),
          status: "none" as const,
          remaining: 0,
        };
      }
      const balance = installmentBalance({
        amountDue: money.due,
        amountPaid: money.paid,
        dueDate: money.dueDate,
        today,
      });
      return {
        studentId: student.id as string,
        firstName: student.first_name as string,
        lastName: student.last_name as string,
        parentPhone: student.parent_phone as string | null,
        formula: (formulaByStudent.get(student.id) ?? []).join(" · "),
        status: balance.status,
        remaining: balance.remaining,
      };
    })
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr"));
  return { group, rows, month };
}

export type OverdueRow = {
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
  phone: string | null;
};

export async function getOverdue(db: Db, month: string | "all", role: Role) {
  const today = todayInCasablanca();
  let query = db
    .from("installments")
    .select("id, student_id, period_month, due_date, amount_due_dh, enrollment_id, payments(amount_dh, voided_at)")
    .lt("due_date", today);
  if (month !== "all") query = query.eq("period_month", month);
  const installments = list(await must(query));
  const open = installments
    .map((installment) => {
      const balance = installmentBalance({
        amountDue: installment.amount_due_dh,
        amountPaid: paidAmount(installment.payments),
        dueDate: installment.due_date,
        today,
      });
      return { installment, balance };
    })
    .filter((item) => item.balance.status === "overdue");
  const studentIds = [...new Set(open.map((item) => item.installment.student_id as string))];
  const enrollmentIds = [...new Set(open.map((item) => item.installment.enrollment_id as string))];
  const [names, levels, enrollments, phones] = await Promise.all([
    studentIds.length
      ? must(db.from("student_names").select("id, first_name, last_name, level_id").in("id", studentIds))
      : Promise.resolve([]),
    getLevels(db),
    enrollmentIds.length
      ? must(db.from("enrollments").select("id, plan:plans(name)").in("id", enrollmentIds))
      : Promise.resolve([]),
    role === "associate" || studentIds.length === 0
      ? Promise.resolve([])
      : must(db.from("students").select("id, parent_phone").in("id", studentIds)),
  ]);
  const nameById = new Map(list(names).map((student) => [student.id as string, student]));
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const planByEnrollment = new Map(list(enrollments).map((enrollment) => [enrollment.id as string, enrollment.plan?.name as string]));
  const phoneById = new Map(list(phones).map((student) => [student.id as string, student.parent_phone as string | null]));
  const rows: OverdueRow[] = open
    .map(({ installment, balance }) => {
      const student = nameById.get(installment.student_id);
      const level = student ? levelById.get(student.level_id) : undefined;
      return {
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
        phone: phoneById.get(installment.student_id) ?? null,
      };
    })
    .sort((a, b) => b.remaining - a.remaining || a.studentName.localeCompare(b.studentName, "fr"));
  return {
    rows,
    totalDue: rows.reduce((sum, row) => sum + row.amountDue, 0),
    totalPaid: rows.reduce((sum, row) => sum + row.paid, 0),
    totalRemaining: rows.reduce((sum, row) => sum + row.remaining, 0),
  };
}

export type TeacherReport = {
  policy: SharePolicy;
  lines: ShareLine[];
  teachers: {
    id: string;
    name: string;
    calculated: number;
    payable: number;
    paid: number;
    remaining: number;
  }[];
  totals: { calculated: number; payable: number; paid: number; remaining: number };
  missing: { levelCode: string; subjectName: string }[];
  payouts: { id: string; teacherId: string; teacherName: string; amount: number; paidOn: string; notes: string | null; voided: boolean }[];
};

export async function getTeacherReport(db: Db, month: string, teacherId?: string): Promise<TeacherReport> {
  const end = monthEnd(month);
  const [settings, levels, subjects, rules, enrollments, installments, members, names, payouts, teachers] =
    await Promise.all([
      getSettings(db),
      getLevels(db),
      getSubjects(db),
      must(db.from("share_rules").select("level_id, subject_id, amount_dh, configured")),
      must(
        db
          .from("enrollments")
          .select("id, student_id, monthly_amount_dh, plan:plans(name, level_id, plan_subjects(subject:subjects(code, name)))")
          .lte("start_month", month)
          .or(`end_month.is.null,end_month.gte.${month}`),
      ),
      must(
        db
          .from("installments")
          .select("enrollment_id, amount_due_dh, due_date, payments(amount_dh, voided_at)")
          .eq("period_month", month),
      ),
      must(
        db
          .from("group_members")
          .select("student_id, joined_on, left_on, group:groups(id, name, subject:subjects(code), teacher:teachers(id, full_name))")
          .lte("joined_on", end)
          .or(`left_on.is.null,left_on.gte.${month}`),
      ),
      must(db.from("student_names").select("id, first_name, last_name, status")),
      must(
        db
          .from("teacher_payouts")
          .select("id, teacher_id, amount_dh, paid_on, notes, voided_at, teacher:teachers(full_name)")
          .eq("period_month", month),
      ),
      must(db.from("teachers").select("id, full_name, phone, active").order("full_name")),
    ]);
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  const nameById = new Map(list(names).map((student) => [student.id as string, student]));
  const moneyByEnrollment = new Map<string, { due: number; paid: number }>();
  list(installments).forEach((installment) => {
    const current = moneyByEnrollment.get(installment.enrollment_id) ?? { due: 0, paid: 0 };
    current.due += installment.amount_due_dh;
    current.paid += paidAmount(installment.payments);
    moneyByEnrollment.set(installment.enrollment_id, current);
  });
  const shareEnrollments = list(enrollments)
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
      };
    })
    .filter((enrollment): enrollment is NonNullable<typeof enrollment> => enrollment != null);

  const assignments = list(members)
    .filter((member) => member.group?.teacher?.id && member.group?.subject?.code)
    .map((member) => ({
      studentId: member.student_id as string,
      subjectCode: member.group.subject.code as string,
      teacherId: member.group.teacher.id as string,
      teacherName: member.group.teacher.full_name as string,
      groupId: member.group.id as string,
      groupName: member.group.name as string,
    }));

  const shareRules = list(rules).map((rule) => ({
    levelCode: levelById.get(rule.level_id)?.code ?? "",
    subjectCode: subjectById.get(rule.subject_id)?.code ?? "",
    amount: rule.amount_dh as number | null,
    configured: rule.configured as boolean,
  }));

  let lines = computeTeacherShares(shareEnrollments, assignments, shareRules, settings.share_policy);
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
  if (!teacherId) list(teachers).forEach((teacher) => teacherIds.add(teacher.id));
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
      calculated,
      payable,
      paid,
      remaining: payable - paid,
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
    policy: settings.share_policy,
    lines,
    teachers: visibleSummaries,
    totals,
    missing: uniqueMissing,
    payouts: teacherId ? payoutRows.filter((payout) => payout.teacherId === teacherId) : payoutRows,
  };
}

export async function getDashboard(db: Db, month: string, role: Role) {
  const next = shiftMonth(month, 1);
  const today = todayInCasablanca();
  const [payments, monthInstallments, settings] = await Promise.all([
    must(
      db
        .from("payments")
        .select("id, amount_dh, voided_at, paid_on, receipt_number, method, student_id, created_at")
        .gte("paid_on", month)
        .lt("paid_on", next)
        .order("created_at", { ascending: false }),
    ),
    must(
      db
        .from("installments")
        .select("student_id, amount_due_dh, due_date, payments(amount_dh, voided_at)")
        .eq("period_month", month),
    ),
    role === "secretary" ? Promise.resolve(null) : getSettings(db).catch(() => null),
  ]);
  const countResult = await db
    .from("student_names")
    .select("id", { count: "exact", head: true })
    .eq("status", "active");
  const collectedRows = list(payments).filter((payment) => !payment.voided_at);
  const collected = collectedRows.reduce((sum, payment) => sum + (payment.amount_dh as number), 0);
  let monthOverdue = 0;
  list(monthInstallments).forEach((installment) => {
    const balance = installmentBalance({
      amountDue: installment.amount_due_dh,
      amountPaid: paidAmount(installment.payments),
      dueDate: installment.due_date,
      today,
    });
    if (balance.status === "overdue") monthOverdue += balance.remaining;
  });
  const allOverdue = await getOverdue(db, "all", role);
  const recentIds = [...new Set(list(payments).slice(0, 8).map((payment) => payment.student_id as string))];
  const recentNames = recentIds.length
    ? list(await must(db.from("student_names").select("id, first_name, last_name").in("id", recentIds)))
    : [];
  const nameById = new Map(recentNames.map((student) => [student.id as string, `${student.last_name} ${student.first_name}`]));
  let teacherRemaining = 0;
  let teacherCalculated = 0;
  if (role !== "secretary" && settings) {
    const report = await getTeacherReport(db, month);
    teacherRemaining = report.totals.remaining;
    teacherCalculated = report.totals.calculated;
  }
  return {
    activeStudents: countResult.count ?? 0,
    collected,
    monthOverdue,
    allOverdue: allOverdue.totalRemaining,
    teacherRemaining,
    teacherCalculated,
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
        .select("period_month, due_date, amount_due_dh, payments(amount_dh, voided_at), enrollment:enrollments(plan:plans(name))")
        .eq("id", payment.installment_id)
        .single(),
    ),
    payment.recorded_by
      ? db.rpc("profile_name", { p_id: payment.recorded_by })
      : Promise.resolve({ data: null, error: null }),
    getSettings(db),
  ]);
  const balance = installmentBalance({
    amountDue: installment.amount_due_dh,
    amountPaid: paidAmount(installment.payments),
    dueDate: installment.due_date,
    today: todayInCasablanca(),
  });
  return {
    id: payment.id as string,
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
    due: installment.amount_due_dh as number,
    remaining: balance.remaining,
    status: balance.status,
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

export async function getOpenInstallments(db: Db, studentId?: string) {
  const today = todayInCasablanca();
  let query = db
    .from("installments")
    .select("id, student_id, period_month, due_date, amount_due_dh, enrollment:enrollments(plan:plans(name)), payments(amount_dh, voided_at)")
    .order("due_date");
  if (studentId) query = query.eq("student_id", studentId);
  const rows = list(await must(query));
  const ids = [...new Set(rows.map((row) => row.student_id as string))];
  const names = ids.length
    ? list(await must(db.from("student_names").select("id, first_name, last_name").in("id", ids)))
    : [];
  const nameById = new Map(names.map((student) => [student.id as string, `${student.last_name} ${student.first_name}`]));
  return rows
    .map((row) => {
      const balance = installmentBalance({
        amountDue: row.amount_due_dh,
        amountPaid: paidAmount(row.payments),
        dueDate: row.due_date,
        today,
      });
      return {
        id: row.id as string,
        studentId: row.student_id as string,
        studentName: nameById.get(row.student_id) ?? "Élève",
        periodMonth: row.period_month as string,
        dueDate: row.due_date as string,
        planName: (row.enrollment?.plan?.name as string) ?? "Formule",
        amountDue: row.amount_due_dh as number,
        paid: balance.paid,
        remaining: balance.remaining,
        status: balance.status,
      };
    })
    .filter((row) => row.remaining > 0);
}

export async function getMonthlyStatement(db: Db, month: string, role: Role) {
  const dashboard = await getDashboard(db, month, role);
  const overdue = await getOverdue(db, month, role);
  const payroll = role === "secretary" ? null : await getTeacherReport(db, month);
  return { dashboard, overdue, payroll };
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
