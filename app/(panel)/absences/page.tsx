import { levelLabel } from "@/lib/format";
import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getGroupRoster, listGroups } from "@/lib/data";
import { CLASS_SLOTS, slotById } from "@/lib/domain/class-slots";
import { formatDay, monthEnd, todayInCasablanca } from "@/lib/dates";
import { whatsappLink } from "@/lib/whatsapp";
import { isStaff } from "@/lib/roles";
import { AbsenceDatePicker, AbsenceSheet, type AbsenceSheetRow } from "@/components/absence-sheet";

function validDate(value: string | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function shortDay(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export default async function AbsencesPage({
  searchParams,
}: {
  searchParams: Promise<{ groupe?: string; niveau?: string; date?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "secretary", "absences"]);
  const params = await searchParams;
  const sessionDate = validDate(params.date) ?? todayInCasablanca();
  const month = `${sessionDate.slice(0, 7)}-01`;

  const groups = (await listGroups(supabase, true)).filter((g) => g.active);

  // Les deux groupes d'horaire s'affichent toujours, même avant le premier choix d'un élève.
  for (const slot of CLASS_SLOTS) {
    if (groups.some((g) => g.id === slot.id)) continue;
    const main = groups.find((g) => !slotById(g.id) && g.level.code === slot.levelCode && g.subject.code === slot.subjectCode);
    if (main) groups.push({ ...main, id: slot.id, name: `${main.name} Groupe ${slot.number}`, count: 0 });
  }

  // Niveaux (classes) triés par ordre pédagogique, en privilégiant ceux qui ont des élèves
  const levelsMap = new Map<
    string,
    { id: string; code: string; name: string; sort_order: number; count: number; groups: typeof groups }
  >();
  for (const g of groups) {
    const existing = levelsMap.get(g.level.id);
    if (existing) {
      existing.count += g.count;
      existing.groups.push(g);
    } else {
      levelsMap.set(g.level.id, {
        id: g.level.id,
        code: g.level.code,
        name: g.level.name,
        sort_order: g.level.sort_order,
        count: g.count,
        groups: [g],
      });
    }
  }
  const levels = [...levelsMap.values()].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "fr"),
  );

  // Matière partagée en groupes d'horaire : le groupe principal garde ceux qui n'ont pas encore choisi.
  const sameClass = (g: { id: string; subject: { id: string } }) => levelGroups.filter((item) => item.subject.id === g.subject.id);
  const groupLabel = (g: { id: string; subject: { id: string; name: string } }) => {
    const slot = slotById(g.id);
    if (slot) return `${g.subject.name} · الكروب ${slot.number} · ${slot.days} ${slot.start}`;
    return sameClass(g).some((item) => slotById(item.id)) ? `${g.subject.name} · ما ختاروش الكروب` : g.subject.name;
  };

  // Déterminer le groupe actif : ?groupe=..., sinon ?niveau=..., sinon premier groupe avec des élèves
  const byGroupParam = params.groupe ? groups.find((g) => g.id === params.groupe) ?? null : null;
  const selectedLevel =
    (byGroupParam ? levels.find((l) => l.id === byGroupParam.level.id) : null) ??
    (params.niveau ? levels.find((l) => l.id === params.niveau) : null) ??
    levels.find((l) => l.count > 0) ??
    levels[0] ??
    null;

  const levelGroups = selectedLevel
    ? [...selectedLevel.groups].sort(
        (a, b) => a.subject.name.localeCompare(b.subject.name, "fr") || a.name.localeCompare(b.name, "fr"),
      )
    : [];

  const group =
    byGroupParam ??
    levelGroups.find((g) => g.count > 0) ??
    levelGroups[0] ??
    null;

  let rows: AbsenceSheetRow[] = [];
  if (group) {
    const [roster, history] = await Promise.all([
      supabase.rpc("absence_roster", { p_group_id: group.id, p_date: sessionDate, p_month: month }),
      supabase
        .from("absences")
        .select("student_id, session_date")
        .in("group_id", sameClass(group).map((item) => item.id))
        .gte("session_date", month)
        .lte("session_date", monthEnd(month))
        .order("session_date"),
    ]);

    const historyByStudent = new Map<string, string[]>();
    if (!history.error) {
      ((history.data ?? []) as { student_id: string; session_date: string }[]).forEach((row) => {
        const list = historyByStudent.get(row.student_id) ?? [];
        list.push(`${shortDay(row.session_date)} (${group.subject.name})`);
        historyByStudent.set(row.student_id, list);
      });
    }

    const dayLabel = formatDay(sessionDate);
    if (!roster.error && roster.data) {
      rows = (
        roster.data as {
          student_id: string;
          first_name: string;
          last_name: string;
          parent_phone: string | null;
          student_phone: string | null;
          paid: boolean;
          absent: boolean;
        }[]
      ).map((student) => {
        const name = `${student.first_name} ${student.last_name}`;
        const message = `السلام، معاكم Excellence Elboukhari. كنخبروكم بلي ${name} غاب على حصة ${group.subject.name} (${group.level.name}) نهار ${dayLabel}. عافاكم تاصلو بينا.`;
        const monthHistory = historyByStudent.get(student.student_id) ?? [];
        return {
          studentId: student.student_id,
          name,
          parentPhone: student.parent_phone,
          studentPhone: student.student_phone,
          paid: Boolean(student.paid),
          absent: Boolean(student.absent),
          whatsappHref: whatsappLink(student.parent_phone, message),
          monthCount: monthHistory.length,
          monthHistory,
        };
      });
    } else {
      // Repli sur la liste standard du groupe si la fonction RPC n'est pas encore installée
      const fallback = await getGroupRoster(supabase, group.id, month).catch(() => null);
      if (fallback) {
        rows = fallback.rows.map((student) => {
          const name = `${student.firstName} ${student.lastName}`;
          const message = `السلام، معاكم Excellence Elboukhari. كنخبروكم بلي ${name} غاب على حصة ${group.subject.name} (${group.level.name}) نهار ${dayLabel}. عافاكم تاصلو بينا.`;
          const monthHistory = historyByStudent.get(student.studentId) ?? [];
          return {
            studentId: student.studentId,
            name,
            parentPhone: student.parentPhone,
            studentPhone: null,
            paid: student.status === "paid",
            absent: false,
            whatsappHref: whatsappLink(student.parentPhone, message),
            monthCount: monthHistory.length,
            monthHistory,
          };
        });
      }
    }
    // Les photos sont réservées à l'admin et à la secrétaire, comme sur les fiches.
    if (isStaff(profile.role) && rows.length > 0) {
      const { data: photos } = await supabase.from("students").select("id, photo_path").in("id", rows.map((row) => row.studentId)).not("photo_path", "is", null);
      const paths = new Map((photos ?? []).map((row) => [row.id as string, row.photo_path as string]));
      rows = rows.map((row) => {
        const path = paths.get(row.studentId);
        return path ? { ...row, photoUrl: `/api/photos/${row.studentId}?size=thumb&v=${encodeURIComponent(path)}` } : row;
      });
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الغياب</h1>
          <p className="lead">
            {group ? `${levelLabel(group.level.code)} · ${groupLabel(group)}` : "ما كاين حتى كروب خدام"} · {formatDay(sessionDate)}
          </p>
        </div>
        <div className="absence-head-actions">
          <AbsenceDatePicker date={sessionDate} groupId={group?.id ?? ""} />
          {group && isStaff(profile.role) ? (
            <a
              className="btn-quiet"
              href={`/api/reports/absences?groupe=${group.id}&mois=${sessionDate.slice(0, 7)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              هبّط الشهر (PDF)
            </a>
          ) : null}
        </div>
      </div>

      <section className="card absence-filter-card">
        <div className="absence-filter-group">
          <span className="absence-filter-label">الكروب</span>
          <div className="absence-chips">
            {levels.map((level) => {
              const active = selectedLevel?.id === level.id;
              return (
                <Link
                  key={level.id}
                  href={`/absences?date=${sessionDate}&niveau=${level.id}`}
                  className={active ? "absence-chip is-active" : "absence-chip"}
                >
                  {levelLabel(level.code)}
                </Link>
              );
            })}
          </div>
        </div>

        {levelGroups.length > 0 ? (
          <div className="absence-filter-group">
            <span className="absence-filter-label">المادة</span>
            <div className="absence-chips">
              {levelGroups.map((item) => {
                const active = group?.id === item.id;
                return (
                  <Link
                    key={item.id}
                    href={`/absences?date=${sessionDate}&groupe=${item.id}`}
                    className={active ? "absence-chip is-active" : "absence-chip"}
                  >
                    {groupLabel(item)} ({item.count})
                  </Link>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {group ? (
        <AbsenceSheet
          key={`${group.id}-${sessionDate}`}
          groupId={group.id}
          sessionDate={sessionDate}
          rows={rows}
          monthLabel={`${levelLabel(group.level.code)} · ${groupLabel(group)}`}
          levelCode={group.level.code}
        />
      ) : (
        <p className="muted">ما كاين حتى كروب خدام. زيد كروب من «الكروبات».</p>
      )}
    </>
  );
}
