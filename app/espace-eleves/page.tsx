import { requireKiosk } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { KioskSpace } from "@/components/kiosk-space";
import { kioskLevels } from "@/lib/kiosk-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "فضاء التلاميذ · Excellence Elboukhari", robots: { index: false, follow: false } };

export default async function StudentSpacePage() {
  await requireKiosk();
  const levels = await kioskLevels();
  return <KioskSpace logoutAction={logout} levels={levels} />;
}
