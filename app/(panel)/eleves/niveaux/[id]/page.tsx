import type React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRoles } from "@/lib/auth";
import { getLevels, listStudents } from "@/lib/data";
import { formatMonth, monthInputValue, parseMonth, todayInCasablanca } from "@/lib/dates";
import { getMessages } from "@/lib/i18n/core";
import { getLocale } from "@/lib/i18n/server";
import { StudentSearchList } from "@/components/student-search-list";
import { LevelStatsBanner } from "@/components/level-stats-banner";
import { LevelMonthStepper } from "@/components/level-month-stepper";
import { currentMonth } from "@/lib/dates";

const GROUP_LABEL: Record<string, string> = {
  "3AC": "3ème collège",
  TCS: "Tronc commun",
  "1BAC": "1er bac",
  "2BAC": "2ème bac",
};

export default async function LevelGroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mois?: string }>;
}) {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const month = parseMonth(query.mois);
  const mois = monthInputValue(month);

  const [levels, allStudents] = await Promise.all([
    getLevels(supabase),
    listStudents(supabase, { level: id, month }),
  ]);
  // Mois passé ou futur : seulement les élèves facturés ce mois-là.
  const isCurrentMonth = month === currentMonth();
  const students = isCurrentMonth
    ? allStudents
    : allStudents.filter((student) => student.paymentStatus !== "none");
  const level = levels.find((item) => item.id === id);
  if (!level) notFound();

  const canEdit = profile.role === "admin" || profile.role === "secretary";
  const canSeeMoney = profile.role === "admin" || profile.role === "secretary";
  const isAdmin = profile.role === "admin";
  // Élèves ayant au moins un paiement (même annulé) : suppression impossible, archivage proposé.
  const [locale, paidRows] = await Promise.all([
    getLocale(),
    isAdmin && students.length > 0
      ? supabase.from("payments").select("student_id").in("student_id", students.map((student) => student.id))
      : Promise.resolve({ data: [] as { student_id: string }[] }),
  ]);
  const paidIds = [...new Set((paidRows.data ?? []).map((row) => row.student_id as string))];

  return (
    <>
      <div className="page-head">
        <div>
          <Link className="back-link" href="/eleves">← Tous les groupes</Link>
          <h1>{GROUP_LABEL[level.code] ?? level.name}</h1>
        </div>
        <LevelMonthStepper levelId={level.id} value={mois} />
        <div className="page-actions">
          <span className="level-tag" style={{ "--lt": level.color } as React.CSSProperties} title={level.name}>
            <span className="level-tag-dot" aria-hidden />
            <span className="level-tag-label">Niveau</span>
            <strong>{level.code}</strong>
          </span>
          {canEdit ? (
            <Link className="btn-blue" href={`/eleves/nouveau?niveau=${level.id}`}>Inscrire</Link>
          ) : null}
          <a className="btn-ghost" href={`/api/reports/groupe?niveau=${level.id}&mois=${mois}`}>PDF</a>
        </div>
      </div>

      <LevelStatsBanner
        title={GROUP_LABEL[level.code] ?? level.name}
        subtitle={`${level.name} · ${formatMonth(month)}`}
        students={students}
        canSeeMoney={canSeeMoney}
      />

      <StudentSearchList
        levelId={level.id}
        levelCode={level.code}
        students={students.map((student) => ({
          id: student.id,
          firstName: student.firstName,
          lastName: student.lastName,
          parentPhone: student.parentPhone,
          hasPhoto: student.hasPhoto,
          photoPath: student.photoPath,
          formula: student.formula,
          monthly: student.monthly,
          paid: student.paid,
          paymentStatus: student.paymentStatus,
        }))}
        canEdit={canEdit}
        canSeeMoney={canSeeMoney}
        admin={
          isAdmin
            ? { labels: getMessages(locale).studentFile, today: todayInCasablanca(), paidIds }
            : undefined
        }
      />
    </>
  );
}
