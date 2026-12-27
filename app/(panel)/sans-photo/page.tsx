import { CheckCircle2 } from "lucide-react";
import { requireRoles } from "@/lib/auth";
import { getStudentsWithoutPhoto } from "@/lib/data";
import { NoPhotoList } from "@/components/no-photo-list";
import { PhotoHero } from "@/components/pay-hero";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { todayInCasablanca } from "@/lib/dates";
import "@/app/pay.css";

/** Élèves inscrits qui n'ont pas encore leur photo, pour aller les voir en classe. */
export default async function NoPhotoPage() {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const board = await getStudentsWithoutPhoto(supabase);
  return (
    <div className="pb">
      <RefreshOnReturn today={todayInCasablanca()} />
      <div className="pb-head">
        <div>
          <h1>اللي ما دايرينش التصويرة</h1>
          <p>اللي دار تصويرتو كيخرج من هنا بوحدو.</p>
        </div>
      </div>
      <PhotoHero total={board.total} missing={board.missing.length} levels={board.levels} />
      {board.missing.length > 0 ? <NoPhotoList students={board.missing} levels={board.levels} /> : (
        <section className="empty-hero">
          <span className="empty-hero-icon" aria-hidden="true"><CheckCircle2 size={44} /></span>
          <h2>كاع التلامذ دايرين التصويرة</h2>
        </section>
      )}
    </div>
  );
}
