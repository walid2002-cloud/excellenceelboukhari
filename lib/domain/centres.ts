/**
 * Les autres centres où enseigne M. Elboukhari. Chaque information est un petit fichier privé dont le NOM porte la valeur :
 * « heure.id.sorte.valeur ». On ne réécrit jamais une liste entière, donc trente élèves peuvent enregistrer en même temps.
 */
export type RecordKind = "n" | "s" | "p" | "f" | "k" | "e" | "c" | "t" | "o" | "x" | "m" | "a";
export type StoredRecord = { file: string; at: number; id: string; kind: RecordKind; value: string };

const FILE = /^(\d{13})\.([a-z0-9]{7,24})\.([nspfkectoxma])\.([A-Za-z0-9_-]+)$/;
export const CENTRE_ID = /^[a-z0-9]{7,24}$/;
export const MAX_STUDENTS = 600;
export const MAX_NAME = 60;

export const recordFile = (at: number, id: string, kind: RecordKind, value: string): string => `${at}.${id}.${kind}.${value}`;

export function readRecord(file: string): StoredRecord | null {
  const match = FILE.exec(file);
  return match ? { file, at: Number(match[1]), id: match[2], kind: match[3] as RecordKind, value: match[4] } : null;
}

/** Pour chaque élève (ou centre), la dernière valeur de chaque sorte. */
export function latest(files: string[]): Map<string, Partial<Record<RecordKind, StoredRecord>>> {
  const byId = new Map<string, Partial<Record<RecordKind, StoredRecord>>>();
  for (const file of files) {
    const record = readRecord(file);
    if (!record) continue;
    const own = byId.get(record.id) ?? {};
    const known = own[record.kind];
    if (!known || record.file > known.file) own[record.kind] = record;
    byId.set(record.id, own);
  }
  return byId;
}

const NONE = "-";
export const encodeName = (name: string, check = false): string => Buffer.from(`${check ? 1 : 0}${name}`, "utf8").toString("base64url");
const decodeName = (value: string) => {
  const text = Buffer.from(value, "base64url").toString("utf8");
  return { name: text.slice(1), check: text[0] === "1" };
};
export const encodePhone = (phone: string | null): string => phone ?? NONE;
const decodePhone = (record?: StoredRecord) => (record && /^0\d{9}$/.test(record.value) ? record.value : null);

export type StudentOption = "svt" | "pc";
export const isOption = (value: unknown): value is StudentOption => value === "svt" || value === "pc";
export const encodeOption = (option: StudentOption | null): string => option ?? NONE;

export type CentreStudent = { id: string; name: string; check: boolean; phone: string | null; parentPhone: string | null; option: StudentOption | null; /** Fichier de la photo : « heure-id ». */ photo: string | null };
export type Centre = { id: string; name: string; /** Mots de passe chiffrés. */ staffPass: string; studentPass: string; /** « wijdane » → admin@wijdane.centre */ slug: string; theme: number };

export function toStudents(files: string[]): CentreStudent[] {
  const students: CentreStudent[] = [];
  for (const [id, own] of latest(files)) {
    if (!own.n || own.x) continue;
    students.push({ id, ...decodeName(own.n.value), phone: decodePhone(own.s), parentPhone: decodePhone(own.p), option: isOption(own.o?.value) ? own.o.value : null, photo: own.f && own.f.value !== NONE ? `${own.f.at}-${id}` : null });
  }
  return students.sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function toCentres(files: string[]): Centre[] {
  const centres: Centre[] = [];
  for (const [id, own] of latest(files)) {
    if (own.x || !own.n || !own.k || !own.e || !own.c || !own.t) continue;
    centres.push({ id, name: decodeName(own.n.value).name, staffPass: own.k.value, studentPass: own.e.value, slug: own.c.value, theme: Number(own.t.value) || 0 });
  }
  return centres.sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/** « 06 12 34 56 78 », « +212 6… » → « 0612345678 » ; null si ce n'est pas un numéro marocain. */
export function cleanPhone(value: string): string | null {
  const digits = value.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/\D/g, "").replace(/^(00)?212/, "0").replace(/^00/, "0");
  return /^0[5-8]\d{8}$/.test(digits) ? digits : null;
}

export const cleanName = (value: string): string => value.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
/** Le nom qu'un élève écrit lui-même : prénom et nom, avec des lettres. Null sinon. */
export function fullName(value: string): string | null {
  const name = cleanName(value);
  return /^[\p{L}\p{M}'’.\- ]+$/u.test(name) && name.split(" ").filter((word) => /\p{L}/u.test(word)).length >= 2 ? name : null;
}
/** Pour comparer deux noms : sans accents ni variantes de lettres. */
export const plainName = (value: string): string =>
  value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim().toLowerCase();

export type CentreRole = "staff" | "eleve";
export const THEMES = 6;
const DOMAIN = ".centre";
export const loginEmail = (slug: string, role: CentreRole): string => `${role === "staff" ? "admin" : "eleves"}@${slug}${DOMAIN}`;

/** « admin@wijdane.centre » → { role: "staff", slug: "wijdane" } ; null pour une adresse normale. */
export function readLogin(email: string): { role: CentreRole; slug: string } | null {
  const match = /^(admin|eleves)@([a-z0-9-]{2,24})\.centre$/.exec(email.trim().toLowerCase());
  return match ? { role: match[1] === "admin" ? "staff" : "eleve", slug: match[2] } : null;
}

const LETTERS: Record<string, string> = {
  ا: "a", أ: "a", إ: "i", آ: "a", ب: "b", ت: "t", ث: "t", ج: "j", ح: "h", خ: "kh", د: "d", ذ: "d", ر: "r", ز: "z", س: "s", ش: "ch", ص: "s", ض: "d", ط: "t", ظ: "d",
  ع: "a", غ: "gh", ف: "f", ق: "q", ك: "k", ل: "l", م: "m", ن: "n", ه: "h", و: "o", ي: "i", ى: "a", ة: "a", ئ: "i", ؤ: "o", گ: "g", ڤ: "v",
};
/** Le nom du centre en lettres simples, pour son adresse ; jamais deux fois la même. */
export function makeSlug(name: string, taken: string[]): string {
  const base = [...name.normalize("NFC")].map((letter) => LETTERS[letter] ?? letter).join("").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^(centre|center)-(?=.)/, "").replace(/^-+|-+$/g, "").slice(0, 18).replace(/-+$/, "");
  const slug = base.length >= 2 ? base : `centre${base}`;
  let next = slug;
  for (let count = 2; taken.includes(next); count += 1) next = `${slug}${count}`;
  return next;
}

/** Un mot de passe se compare sans espaces ni majuscules, et avec les chiffres arabes acceptés : moins d'erreurs au téléphone. */
export const plainPassword = (text: string): string =>
  text.normalize("NFKC").replace(/\s+/g, "").replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).toLowerCase();
/** Celui que le propriétaire choisit : lettres françaises et chiffres, faciles à taper partout. */
export const isPassword = (text: string): boolean => /^[a-z0-9._-]{6,30}$/.test(text);
