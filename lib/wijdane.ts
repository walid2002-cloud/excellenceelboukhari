import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { WijdaneStudent } from "@/lib/domain/wijdane";

// La liste enregistrée avant l'espace des centres : on la lit une seule fois pour créer « وجدان أكاديمي ».
const BUCKET = "wijdane";
const FILE = "eleves.json";

const isMissing = (error: { message?: string; status?: number; statusCode?: string }) =>
  String(error.statusCode ?? error.status) === "404" || /not.?found/i.test(error.message ?? "");

/** La liste enregistrée (d’anciennes versions en faisaient plusieurs groupes : on les réunit) ; vide si rien n'est encore enregistré. Une panne lève une erreur. */
export async function readWijdane(): Promise<WijdaneStudent[]> {
  const { data, error } = await createAdminClient().storage.from(BUCKET).download(FILE, { cacheNonce: String(Date.now()) });
  if (error) {
    if (isMissing(error)) return [];
    throw new Error(error.message);
  }
  return (JSON.parse(await data.text()) as { groups: WijdaneStudent[][] }).groups.flat();
}
