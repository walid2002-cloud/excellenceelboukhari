import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, LogOut } from "lucide-react";
import { CentreSwitch } from "@/components/centre-switch";
import { WijdaneList } from "@/components/wijdane-list";
import { logout } from "@/lib/actions";
import { requireViewer } from "@/lib/auth";
import { readWijdane } from "@/lib/wijdane";

export const metadata: Metadata = { title: "وجدان أكاديمي" };

export default async function WijdanePage() {
  const { profile } = await requireViewer();
  const students = await readWijdane().catch((error) => {
    console.error("Wijdane :", error instanceof Error ? error.message : error);
    return null;
  });
  return (
    <main className="ch-page ch-show wj" dir="rtl" lang="ar-MA">
      <header className="ch-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-dark.png" alt="Excellence Elboukhari" className="ch-logo" width={150} height={150} />
        <h1>التلامذ ديالك، ميسي</h1>
        {profile.role === "admin" ? <Link href="/" className="ch-back"><ArrowRight size={20} aria-hidden="true" /> رجع</Link> : null}
      </header>
      <CentreSwitch current="wijdane" />
      {students ? <WijdaneList students={students} /> : <p className="ch-note">ما قدرناش نجيبو الليستة دابا. عاود من بعد.</p>}
      <form action={logout} className="ch-exit">
        <button type="submit"><LogOut size={18} aria-hidden="true" /> خرج</button>
      </form>
    </main>
  );
}
