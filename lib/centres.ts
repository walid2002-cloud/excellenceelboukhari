import "server-only";

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import sharp from "sharp";
import { requireViewer } from "@/lib/auth";
import { encodeName, encodeOption, latest, makeSlug, plainPassword, readLogin, recordFile, readRecord, toCentres, toStudents, CENTRE_ID, THEMES, type Centre, type CentreRole, type CentreStudent, type RecordKind, type StudentOption } from "@/lib/domain/centres";
import { encodeAbsence, encodePaid, encodePrices, readPrices, toMonth, withoutPack, type CentreMonth, type Prices } from "@/lib/domain/centre-month";
import { createAdminClient } from "@/lib/supabase/admin";
import { serviceKey } from "@/lib/supabase/env";
import { readWijdane } from "@/lib/wijdane";

// Un espace privé à part : rien de ces centres n'entre dans les tables d'Excellence, et rien d'Excellence n'est lu ici.
const BUCKET = "centres";
const CONFIG = "config";
const WIJDANE = "wijdane";

const bucket = () => createAdminClient().storage.from(BUCKET);
const isMissing = (error: { message?: string; status?: number; statusCode?: string }) =>
  String(error.statusCode ?? error.status) === "404" || /not.?found/i.test(error.message ?? "");

async function files(folder: string): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket().list(folder, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) {
      if (isMissing(error)) return [];
      throw new Error(error.message);
    }
    names.push(...data.map((file) => file.name));
    if (data.length < 1000) return names;
  }
}

async function put(folder: string, name: string, body: Uint8Array | string = "1", type = "text/plain"): Promise<void> {
  const save = () => bucket().upload(`${folder}/${name}`, typeof body === "string" ? new Blob([body], { type }) : new Blob([body as BlobPart], { type }), { contentType: type, upsert: true });
  let { error } = await save();
  if (error && isMissing(error)) {
    // Première fois : l'espace privé n'existe pas encore.
    const created = await createAdminClient().storage.createBucket(BUCKET, { public: false });
    if (created.error && !/exist/i.test(created.error.message)) throw new Error(created.error.message);
    ({ error } = await save());
  }
  if (error) throw new Error(error.message);
}

async function putAll(folder: string, names: string[]): Promise<void> {
  const queue = [...names];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await put(folder, next);
  }));
}

const studentsFolder = (centreId: string) => `c-${centreId}`;

/** Écrit une valeur, puis enlève les anciennes ; « start » : seulement celles qui commencent ainsi (le même jour). */
async function write(folder: string, id: string, kind: RecordKind, value: string, body?: Uint8Array, start = ""): Promise<number> {
  const at = Date.now();
  const name = recordFile(at, id, kind, value);
  await put(folder, name, body, body ? "image/jpeg" : undefined);
  const old = (await files(folder)).map(readRecord).filter((row) => row && row.id === id && row.kind === kind && row.value.startsWith(start) && row.file < name).map((row) => `${folder}/${row!.file}`);
  if (old.length) await bucket().remove(old);
  return at;
}

/* Les mots de passe sont tirés au hasard et chiffrés avec la clé du serveur : le propriétaire peut les revoir, le stockage seul ne les donne pas. */
const secret = (use: string) => {
  const key = serviceKey();
  if (!key) throw new Error("La clé secrète Supabase est absente.");
  return createHash("sha256").update(`centres:${use}:${key}`).digest();
};
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const newPassword = (groups: number) => Array.from({ length: groups }, () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")).join("-");
const STAFF_GROUPS = 3;
const STUDENT_GROUPS = 2;
function seal(text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret("pass"), iv);
  return Buffer.concat([iv, cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}
function unseal(value: string): string | null {
  try {
    const data = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", secret("pass"), data.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
/** Pour le propriétaire seulement. */
export const passwords = (centre: Centre) => ({ staff: unseal(centre.staffPass), eleve: unseal(centre.studentPass) });

async function writeCentre(id: string, name: string, slug: string, theme: number): Promise<void> {
  const at = Date.now();
  // Le nom en dernier : un centre n'existe que lorsqu'il est complet.
  await Promise.all([
    put(CONFIG, recordFile(at, id, "k", seal(newPassword(STAFF_GROUPS)))), put(CONFIG, recordFile(at, id, "e", seal(newPassword(STUDENT_GROUPS)))),
    put(CONFIG, recordFile(at, id, "c", slug)), put(CONFIG, recordFile(at, id, "t", String(theme))),
  ]);
  await put(CONFIG, recordFile(at, id, "n", encodeName(name)));
}

/** La liste de « وجدان أكاديمي » enregistrée avant les centres devient le premier centre. Peut être rejoué sans doublon. */
async function importWijdane(): Promise<boolean> {
  const old = await readWijdane();
  if (old.length === 0) return false;
  const at = Date.now();
  await putAll(studentsFolder(WIJDANE), old.map((student, index) => recordFile(at, `00000000${index.toString(36).padStart(3, "0")}wijd`, "n", encodeName(student.name, student.check))));
  await writeCentre(WIJDANE, "وجدان أكاديمي", "wijdane", 0);
  return true;
}

export async function listCentres(): Promise<Centre[]> {
  const names = await files(CONFIG);
  if (!latest(names).get(WIJDANE)?.n && !latest(names).get(WIJDANE)?.x && (await importWijdane())) return toCentres(await files(CONFIG));
  return toCentres(names);
}

export const centreStudents = async (centreId: string): Promise<CentreStudent[]> => toStudents(await files(studentsFolder(centreId)));

export async function createCentre(name: string, known: Centre[]): Promise<string> {
  const id = `${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
  // L'allure la moins utilisée : deux centres voisins ne se ressemblent pas.
  const used = (theme: number) => known.filter((centre) => centre.theme === theme).length;
  const theme = Array.from({ length: THEMES }, (_, index) => index).sort((a, b) => used(a) - used(b) || a - b)[0];
  await writeCentre(id, name, makeSlug(name, ["wijdane", ...known.map((centre) => centre.slug)]), theme);
  return id;
}
export const renameCentre = (id: string, name: string) => write(CONFIG, id, "n", encodeName(name));
/** Le mot de passe choisi, sinon un nouveau tiré au hasard. */
export const changePassword = (id: string, role: CentreRole, chosen?: string) =>
  write(CONFIG, id, role === "staff" ? "k" : "e", seal(chosen ?? newPassword(role === "staff" ? STAFF_GROUPS : STUDENT_GROUPS)));
export const hideCentre = (id: string) => write(CONFIG, id, "x", "1");

export async function addNames(centreId: string, names: { name: string; check: boolean }[], option: StudentOption | null = null): Promise<string[]> {
  const at = Date.now();
  const ids = names.map((_, index) => `${at.toString(36)}${index.toString(36).padStart(3, "0")}${randomBytes(2).toString("hex")}`);
  await putAll(studentsFolder(centreId), names.flatMap(({ name, check }, index) => {
    const id = ids[index];
    return [...(option ? [recordFile(at, id, "o", encodeOption(option))] : []), recordFile(at, id, "n", encodeName(name, check))];
  }));
  return ids;
}
export const setValue = (centreId: string, studentId: string, kind: "n" | "s" | "p" | "o", value: string) => write(studentsFolder(centreId), studentId, kind, value);

export async function removeStudentFiles(centreId: string, studentId: string): Promise<void> {
  const folder = studentsFolder(centreId);
  const own = (await files(folder)).filter((file) => readRecord(file)?.id === studentId).map((file) => `${folder}/${file}`);
  const { error } = await bucket().remove(own);
  if (error) throw new Error(error.message);
}

/* Un dossier par mois : qui a payé et qui était absent. */
const monthFolder = (centreId: string, month: string) => `m-${centreId}-${month}`;
export const centreMonth = async (centreId: string, month: string): Promise<CentreMonth> => toMonth(await files(monthFolder(centreId, month)));
export const setPaid = (centreId: string, month: string, studentId: string, paid: { pack: boolean; amount: number } | null) =>
  write(monthFolder(centreId, month), studentId, "m", encodePaid(paid));
/** Note d'un coup le mois payé d'une liste ; ceux qui sont déjà notés ne changent pas. */
export async function setAllPaid(centreId: string, month: string, studentIds: string[], amount: number): Promise<void> {
  const known = new Set((await centreMonth(centreId, month)).paid.map((paid) => paid.id));
  const at = Date.now();
  await putAll(monthFolder(centreId, month), studentIds.filter((id) => !known.has(id)).map((id) => recordFile(at, id, "m", encodePaid({ pack: false, amount }))));
}
export const setAbsent = (centreId: string, day: string, studentId: string, absent: boolean) =>
  write(monthFolder(centreId, day.slice(0, 7)), studentId, "a", encodeAbsence(day, absent), undefined, day.slice(8));

/** Les deux prix du centre, choisis par le propriétaire. Ceux de « وجدان أكاديمي » sont connus. */
export async function centrePrices(centreId: string): Promise<Prices> {
  const names = await files(CONFIG);
  const prices = readPrices(latest(names).get(centreId)?.m?.value) ?? (centreId === WIJDANE ? { pack: 125, solo: 140 } : { pack: 0, solo: 0 });
  const name = toCentres(names).find((centre) => centre.id === centreId)?.name ?? "";
  return withoutPack(name) ? { pack: 0, solo: prices.solo || prices.pack, single: true } : prices;
}
export const setPrices = (centreId: string, prices: Prices) => write(CONFIG, centreId, "m", encodePrices(prices));

/** Photo remise droite, réduite et sans données cachées. Lève une erreur si ce n'est pas une image. */
export async function setPhoto(centreId: string, studentId: string, bytes: Uint8Array): Promise<void> {
  const image = await sharp(Buffer.from(bytes)).rotate().resize(800, 800, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer();
  await write(studentsFolder(centreId), studentId, "f", "jpg", new Uint8Array(image));
}
export const clearPhoto = (centreId: string, studentId: string) => write(studentsFolder(centreId), studentId, "f", "-");

/* Qui a le droit : le propriétaire (compte « شوف »), ou le compte d'un centre, gardé dans un cookie signé. */
export type Access = { by: "chouf"; id: string } | { by: "centre" };
export type Opened = { centre: Centre; role: "chouf" | CentreRole };

const COOKIE = "centre_session";
const DAYS: Record<CentreRole, number> = { staff: 30, eleve: 7 };
const same = (a: string, b: string) => {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
};
/** La signature dépend du mot de passe : le changer ferme toutes les sessions ouvertes. */
const sign = (centre: Centre, role: CentreRole, until: number) =>
  createHmac("sha256", secret("session")).update(`${centre.id}.${role}.${until}.${role === "staff" ? centre.staffPass : centre.studentPass}`).digest("base64url");

export async function enterCentre(email: string, password: string): Promise<boolean> {
  const login = readLogin(email);
  if (!login) return false;
  const centre = (await listCentres()).find((item) => item.slug === login.slug);
  const known = centre ? passwords(centre)[login.role] : null;
  // On compare même sans centre : la réponse ne dit pas si l'adresse existe.
  const right = same(plainPassword(password), known ?? randomBytes(16).toString("hex"));
  if (!centre || !known || !right) return false;
  const until = Date.now() + DAYS[login.role] * 86_400_000;
  (await cookies()).set(COOKIE, `${centre.id}.${login.role}.${until}.${sign(centre, login.role, until)}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS[login.role] * 86_400,
  });
  return true;
}
export async function leaveCentre(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

async function session(): Promise<Opened | null> {
  const [id, role, until, signature, extra] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!id || !signature || extra !== undefined || (role !== "staff" && role !== "eleve") || !(Number(until) > Date.now())) return null;
  const centre = (await listCentres()).find((item) => item.id === id);
  return centre && same(signature, sign(centre, role, Number(until))) ? { centre, role } : null;
}

/** Le centre auquel cet accès donne droit, sinon null. Chaque lecture et chaque écriture passe par ici. */
export async function openCentre(access: Access): Promise<Opened | null> {
  if (access?.by === "centre") return session();
  if (access?.by !== "chouf") return null;
  await requireViewer();
  if (!CENTRE_ID.test(String(access.id))) return null;
  const centre = (await listCentres()).find((item) => item.id === access.id);
  return centre ? { centre, role: "chouf" } : null;
}

const NOT_FOUND = () => new Response("ما كايناش التصويرة", { status: 404 });

export async function centrePhoto(access: Access, file: string): Promise<Response> {
  const match = /^(\d{13})-([a-z0-9]{7,24})$/.exec(file);
  const centre = match ? (await openCentre(access))?.centre : null;
  if (!match || !centre) return NOT_FOUND();
  const { data } = await bucket().download(`${studentsFolder(centre.id)}/${recordFile(Number(match[1]), match[2], "f", "jpg")}`);
  if (!data) return NOT_FOUND();
  const image = sharp(Buffer.from(await data.arrayBuffer()));
  const { width = 1, height = 1 } = await image.metadata();
  const side = Math.min(width, height);
  // Un carré pris vers le haut sur une photo debout : le visage n'est pas coupé.
  const small = await image
    .extract({ left: Math.round((width - side) / 2), top: Math.round((height - side) * 0.25), width: side, height: side })
    .resize(400, 400, { withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  return new Response(new Uint8Array(small), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
}
