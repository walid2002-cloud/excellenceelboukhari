import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { formatDay } from "@/lib/dates";
import { CLASS_SLOTS } from "@/lib/domain/class-slots";
import { createAdminClient } from "@/lib/supabase/admin";
import { DeletePhotoButton } from "@/components/delete-photo-button";

export const dynamic = "force-dynamic";

type Change = {
  id: string;
  created_at: string;
  action: "student_self_name" | "student_self_photo" | "student_self_phone" | "student_slot_chosen";
  student_id: string | null;
  first_name: string | null;
  last_name: string | null;
  details: Record<string, string | null> | null;
};

function time(iso: string) {
  return new Intl.DateTimeFormat("ar-MA", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" }).format(new Date(iso));
}

/** Ce que les élèves ont modifié depuis le compte partagé « Espace élèves ». */
export default async function StudentSpaceChangesPage() {
  const { supabase, profile } = await requireRoles(["admin", "secretary"]);
  const { data, error } = await supabase.rpc("student_self_changes", { p_limit: 200 });
  // Les groupes choisis ne sont pas dans cette fonction de la base : on les lit dans le journal.
  const { data: choices } = await createAdminClient().from("audit_log").select("id, created_at, action, entity_id, details")
    .eq("action", "student_slot_chosen").order("created_at", { ascending: false }).limit(200);
  const slotRows = (choices ?? []).map((row) => ({ ...row, student_id: row.entity_id, first_name: null, last_name: null }) as unknown as Change);
  const rows = [...(Array.isArray(data) ? (data as Change[]) : []), ...slotRows]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 200);
  // Nom et photo actuels de chaque élève (la photo encore en place garde son bouton Supprimer).
  const ids = [...new Set(rows.map((r) => r.student_id).filter(Boolean))] as string[];
  const current = new Map<string, string | null>();
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: students } = await supabase.from("students").select("id, first_name, last_name, photo_path").in("id", ids);
    for (const s of students ?? []) {
      current.set(s.id as string, (s.photo_path as string | null) ?? null);
      names.set(s.id as string, `${s.last_name} ${s.first_name}`);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">القراية</p>
          <h1>فضاء التلاميذ</h1>
          <p className="lead">السميات والتصاور والنمر والكروبات اللي ختارو التلامذ.</p>
        </div>
      </div>

      <section className="card ks-admin-help">
        <p>
          التلامذ كيدخلو بالحساب المشترك <strong>فضاء التلاميذ</strong> (كيتصاوب من <Link href="/equipe">الفريق</Link>). يقدرو غير يصححو السمية، يحطو التصويرة والنمرة، ويختارو الكروب. ما كيشوفوش الفلوس.
        </p>
      </section>

      {error ? (
        <div className="callout"><strong>اللائحة ما خداماش</strong><p>خاص السكريبت « security_and_student_space » يتنفذ ف Supabase.</p></div>
      ) : rows.length === 0 ? (
        <div className="empty-state"><p>ما تبدل والو باقي.</p></div>
      ) : (
        <ul className="ks-admin-list">
          {rows.map((row) => {
            const d = row.details ?? {};
            const name = names.get(row.student_id ?? "") ?? (`${row.last_name ?? ""} ${row.first_name ?? ""}`.trim() || "تلميذ تمسح");
            const photo = row.student_id ? current.get(row.student_id) : null;
            const slot = row.action === "student_slot_chosen" ? CLASS_SLOTS.find((item) => item.number === Number(d.slot)) : null;
            return (
              <li key={row.id} className="ks-admin-row">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="ks-admin-photo" src={`/api/photos/${row.student_id}?size=thumb&v=${encodeURIComponent(photo)}`} alt="" />
                ) : (
                  <span className="ks-admin-icon" aria-hidden="true">{row.action === "student_self_phone" ? "☎" : slot ? slot.number : "Aa"}</span>
                )}
                <div className="ks-admin-text">
                  {row.student_id ? <Link href={`/eleves/${row.student_id}`}><strong>{name}</strong></Link> : <strong>{name}</strong>}
                  {slot ? (
                    <span>الكروب ديال <bdi>{slot.subjectCode}</bdi>: <b>الكروب {slot.number} · {slot.days} <bdi dir="ltr">{slot.start}</bdi></b></span>
                  ) : row.action === "student_self_phone" ? (
                    <span>
                      {d.field === "parent" ? "نمرة الوالدين" : "نمرة التلميذ"} :{" "}
                      <a href={`tel:${d.new_phone ?? ""}`}><b><bdi dir="ltr">{d.new_phone}</bdi></b></a>
                      {d.old_phone ? <> (قبل: <s><bdi dir="ltr">{d.old_phone}</bdi></s>)</> : null}
                    </span>
                  ) : row.action === "student_self_name" ? (
                    <span>
                      السمية تصححات: <s>{d.old_last_name} {d.old_first_name}</s> → <b>{d.new_last_name} {d.new_first_name}</b>
                    </span>
                  ) : (
                    <span>
                      {d.old_path ? "التصويرة تبدلات" : "التصويرة تزادت"}
                      {row.student_id && current.get(row.student_id) !== d.new_path ? " · ما بقاتش خدامة" : ""}
                    </span>
                  )}
                </div>
                {profile.role === "admin" && row.action === "student_self_photo" && row.student_id && current.get(row.student_id) === d.new_path ? (
                  <DeletePhotoButton studentId={row.student_id} variant="inline" />
                ) : null}
                <time className="ks-admin-time" dateTime={row.created_at}>
                  {formatDay(row.created_at.slice(0, 10))} · {time(row.created_at)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
