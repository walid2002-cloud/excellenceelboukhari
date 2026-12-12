import { requireRoles } from "@/lib/auth";
import { getLevels, listGroups, listTeachers } from "@/lib/data";
import { TeacherTabs } from "@/components/teacher-tabs";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { TeachersDirectory, type TeacherRecord } from "@/components/teachers-directory";

export default async function TeachersManagePage({
  searchParams,
}: {
  searchParams: Promise<{ nouveau?: string }>;
}) {
  const [{ supabase, profile }, locale] = await Promise.all([requireRoles(["admin"]), getLocale()]);
  const params = await searchParams;

  const [levels, groups, teachers, payoutsRes, allGroupsRes] = await Promise.all([
    getLevels(supabase),
    listGroups(supabase),
    listTeachers(supabase),
    supabase.from("teacher_payouts").select("teacher_id"),
    supabase.from("groups").select("teacher_id"),
  ]);

  const payoutCounts = new Map<string, number>();
  for (const row of payoutsRes.data ?? []) {
    const tid = row.teacher_id as string | null;
    if (tid) payoutCounts.set(tid, (payoutCounts.get(tid) ?? 0) + 1);
  }

  const totalGroupCounts = new Map<string, number>();
  for (const row of allGroupsRes.data ?? []) {
    const tid = row.teacher_id as string | null;
    if (tid) totalGroupCounts.set(tid, (totalGroupCounts.get(tid) ?? 0) + 1);
  }

  const teacherRecords: TeacherRecord[] = teachers.map((t) => ({
    ...t,
    payoutCount: payoutCounts.get(t.id) ?? 0,
    totalGroupCount: totalGroupCounts.get(t.id) ?? 0,
  }));

  return (
    <>
      <TeacherTabs role={profile.role} active="list" m={getMessages(locale)} />
      <TeachersDirectory
      levels={levels}
      initialGroups={groups}
      initialTeachers={teacherRecords}
      isAdmin={profile.role === "admin"}
      openNewInitially={params.nouveau === "1"}
      />
    </>
  );
}
