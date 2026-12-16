import { requireKiosk } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { KioskSpace } from "@/components/kiosk-space";

export const dynamic = "force-dynamic";
export const metadata = { title: "Espace élèves · Excellence Elboukhari", robots: { index: false, follow: false } };

export default async function StudentSpacePage() {
  await requireKiosk();
  return <KioskSpace logoutAction={logout} />;
}
