import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { WijdaneStudent } from "@/lib/domain/wijdane";

// Un fichier privé à part : ces élèves n'entrent dans aucune table du centre, et leurs noms ne sont pas dans le code (dépôt public).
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

export async function writeWijdaneFile(students: WijdaneStudent[]): Promise<boolean> {
  const storage = createAdminClient().storage;
  const body = new Blob([JSON.stringify({ groups: [students] })], { type: "application/json" });
  const save = () => storage.from(BUCKET).upload(FILE, body, { upsert: true, cacheControl: "0", contentType: "application/json" });
  const first = await save();
  if (!first.error) return true;
  if (!isMissing(first.error)) {
    console.error("Wijdane, enregistrement :", first.error.message);
    return false;
  }
  // Première fois : le dossier privé n'existe pas encore.
  const created = await storage.createBucket(BUCKET, { public: false });
  if (created.error && !/exist/i.test(created.error.message)) {
    console.error("Wijdane, dossier :", created.error.message);
    return false;
  }
  const second = await save();
  if (second.error) console.error("Wijdane, enregistrement :", second.error.message);
  return !second.error;
}
