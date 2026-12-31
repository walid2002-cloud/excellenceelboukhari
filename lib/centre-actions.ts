"use server";

import { createDecipheriv } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { addNames, centreStudents, changePassword, clearPhoto, createCentre, hideCentre, leaveCentre, listCentres, openCentre, passwords, removeStudentFiles, renameCentre, centrePrices, setAbsent, setAllPaid, setPaid, setPhoto, setPrices, setValue, type Access, type Opened } from "@/lib/centres";
import { cleanName, cleanPhone, encodeName, encodeOption, encodePhone, fullName, isOption, isPassword, MAX_STUDENTS, plainName, plainPassword, type StudentOption } from "@/lib/domain/centres";
import { todayInCasablanca } from "@/lib/dates";
import { isDay, isMonth, isSingle, MAX_PRICE, type CentreList } from "@/lib/domain/centre-month";
import { parseWijdane } from "@/lib/domain/wijdane";
import { WIJDANE_SEED } from "@/lib/wijdane-seed";

export type Result = { ok?: string; error?: string; id?: string };
const DENIED: Result = { error: "ما عندكش الحق. عاود دخل بالإيميل والمودباس." };
const FAILED: Result = { error: "ما تسجلش. عاود." };

/** Vérifie l'accès, fait le travail, puis remet les pages à jour. */
async function run(access: Access, who: Opened["role"][], work: (centreId: string) => Promise<Result>): Promise<Result> {
  const opened = await openCentre(access).catch(() => null);
  if (!opened || !who.includes(opened.role)) return DENIED;
  try {
    const result = await work(opened.centre.id);
    revalidatePath("/chouf", "layout");
    revalidatePath("/centre");
    return result;
  } catch (error) {
    console.error("Centre :", error instanceof Error ? error.message : error);
    return FAILED;
  }
}
const TEAM: Opened["role"][] = ["chouf", "staff"];
const ALL: Opened["role"][] = ["chouf", "staff", "eleve"];
const GONE: Result = { error: "هاد التلميذ ما بقاش فالليستة." };
const find = async (centreId: string, studentId: string) => (await centreStudents(centreId)).find((student) => student.id === String(studentId));

export async function logoutCentre(): Promise<void> {
  await leaveCentre();
  redirect("/login");
}

/** La première liste de « وجدان أكاديمي », si on colle son code. */
function seedText(key: string): string | null {
  try {
    const data = Buffer.from(WIJDANE_SEED, "base64");
    const decipher = createDecipheriv("aes-128-gcm", Buffer.from(key, "hex"), data.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export async function addStudents(access: Access, input: string, option: StudentOption | null = null): Promise<Result> {
  return run(access, TEAM, async (centreId) => {
    const typed = String(input ?? "").slice(0, 60_000);
    const text = /^[0-9a-f]{32}$/.test(typed.trim()) ? seedText(typed.trim()) ?? "" : typed;
    const known = await centreStudents(centreId);
    const seen = new Set(known.map((student) => plainName(student.name)));
    const wanted = parseWijdane(text).map((row) => ({ ...row, name: cleanName(row.name) })).filter((row) => row.name.length >= 2);
    if (wanted.length === 0) return { error: "كتب السمية ديال التلميذ." };
    const fresh = wanted.filter((row) => !seen.has(plainName(row.name)) && Boolean(seen.add(plainName(row.name))));
    if (fresh.length === 0) return { error: wanted.length === 1 ? "هاد التلميذ كاين ديجا فالليستة." : "هاد التلامذ كاينين ديجا فالليستة." };
    if (known.length + fresh.length > MAX_STUDENTS) return { error: `الحد هو ${MAX_STUDENTS} تلميذ.` };
    await addNames(centreId, fresh, isOption(option) ? option : null);
    const skipped = wanted.length - fresh.length;
    return { ok: `${fresh.length === 1 ? `${fresh[0].name} تزاد.` : `تزادو ${fresh.length}.`}${skipped ? ` ${skipped} كانو ديجا.` : ""}` };
  });
}

export async function saveStudent(access: Access, studentId: string, name: string, phone: string, parentPhone: string): Promise<Result> {
  return run(access, TEAM, async (centreId) => {
    const student = await find(centreId, studentId);
    if (!student) return GONE;
    const clean = cleanName(String(name ?? ""));
    if (clean.length < 2) return { error: "كتب السمية." };
    const [own, parent] = [String(phone ?? "").trim(), String(parentPhone ?? "").trim()];
    if ((own && !cleanPhone(own)) || (parent && !cleanPhone(parent))) return { error: "النمرة ماشي صحيحة. خاصها 10 أرقام، بحال 0612345678." };
    if (clean !== student.name || student.check) await setValue(centreId, student.id, "n", encodeName(clean));
    if (cleanPhone(own) !== student.phone) await setValue(centreId, student.id, "s", encodePhone(cleanPhone(own)));
    if (cleanPhone(parent) !== student.parentPhone) await setValue(centreId, student.id, "p", encodePhone(cleanPhone(parent)));
    return { ok: "تسجّل." };
  });
}

const NAME_RULE: Result = { error: "كتب السمية والكنية بالحروف." };
const TAKEN: Result = { error: "هاد السمية كاينة ديجا. قلّب عليها فالليستة." };

/** Un élève absent de la liste s'ajoute lui-même. */
export async function joinCentre(access: Access, name: string): Promise<Result> {
  return run(access, ALL, async (centreId) => {
    const clean = fullName(String(name ?? ""));
    if (!clean) return NAME_RULE;
    const known = await centreStudents(centreId);
    if (known.some((student) => plainName(student.name) === plainName(clean))) return TAKEN;
    if (known.length >= MAX_STUDENTS) return { error: `الحد هو ${MAX_STUDENTS} تلميذ.` };
    const [id] = await addNames(centreId, [{ name: clean, check: false }]);
    return { ok: "تزادت السمية ديالك.", id };
  });
}

/** L'élève corrige son nom, par exemple pour l'écrire en français. */
export async function renameStudent(access: Access, studentId: string, name: string): Promise<Result> {
  return run(access, ALL, async (centreId) => {
    const clean = fullName(String(name ?? ""));
    if (!clean) return NAME_RULE;
    const known = await centreStudents(centreId);
    const student = known.find((item) => item.id === String(studentId));
    if (!student) return GONE;
    if (known.some((item) => item.id !== student.id && plainName(item.name) === plainName(clean))) return TAKEN;
    await setValue(centreId, student.id, "n", encodeName(clean));
    return { ok: "السمية تبدلات." };
  });
}

/** L'élève ne peut que mettre ses numéros : il ne les voit pas et ne les efface pas. */
export async function savePhones(access: Access, studentId: string, phone: string, parentPhone: string): Promise<Result> {
  return run(access, ALL, async (centreId) => {
    const student = await find(centreId, studentId);
    if (!student) return GONE;
    const [own, parent] = [String(phone ?? "").trim(), String(parentPhone ?? "").trim()];
    if (!own && !parent) return { error: "كتب نمرة وحدة على الأقل." };
    if ((own && !cleanPhone(own)) || (parent && !cleanPhone(parent))) return { error: "النمرة ماشي صحيحة. خاصها 10 أرقام، بحال 0612345678." };
    if (own) await setValue(centreId, student.id, "s", encodePhone(cleanPhone(own)));
    if (parent) await setValue(centreId, student.id, "p", encodePhone(cleanPhone(parent)));
    return { ok: "النمرة تسجلات." };
  });
}

/** SVT ou PC se choisit une seule fois. « change » : le secrétariat corrige une erreur ; un élève ne peut jamais. */
export async function chooseOption(access: Access, studentId: string, option: StudentOption | null, change = false): Promise<Result> {
  return run(access, isOption(option) && !change ? ALL : TEAM, async (centreId) => {
    if (option !== null && !isOption(option)) return FAILED;
    const student = await find(centreId, studentId);
    if (!student) return GONE;
    if (student.option && student.option !== option && change !== true) return { error: `Option ${student.option.toUpperCase()} راه مسجلة من قبل. غير الادمين يقدر يبدلها.` };
    await setValue(centreId, student.id, "o", encodeOption(option));
    return { ok: option ? `Option ${option.toUpperCase()} تسجلات.` : `Option ديال ${student.name} تحيدات.` };
  });
}

export async function savePhoto(access: Access, studentId: string, form: FormData): Promise<Result> {
  return run(access, ALL, async (centreId) => {
    const student = await find(centreId, studentId);
    if (!student) return GONE;
    const file = form.get("photo");
    if (!(file instanceof File) || file.size === 0) return { error: "ختار تصويرة." };
    if (file.size > 7 * 1024 * 1024) return { error: "التصويرة كبيرة بزاف." };
    try {
      await setPhoto(centreId, student.id, new Uint8Array(await file.arrayBuffer()));
    } catch (error) {
      if (/unsupported image|Input buffer|corrupt|VipsJpeg/i.test(error instanceof Error ? error.message : "")) return { error: "هاد الفيشي ماشي تصويرة. جرب وحدة أخرى." };
      throw error;
    }
    return { ok: "التصويرة تسجلات." };
  });
}

export async function deletePhoto(access: Access, studentId: string): Promise<Result> {
  return run(access, TEAM, async (centreId) => {
    if (!(await find(centreId, studentId))) return GONE;
    await clearPhoto(centreId, String(studentId));
    return { ok: "التصويرة تمسحات." };
  });
}

/** « خلّص PACK », « خلّص SANS PACK » ou rien. Le prix vient du serveur ; le secrétariat ne le voit jamais. */
export async function markPaid(access: Access, studentId: string, month: string, choice: "pack" | "solo" | null): Promise<Result> {
  return run(access, TEAM, async (centreId) => {
    if (!isMonth(month, todayInCasablanca()) || (choice !== null && choice !== "pack" && choice !== "solo")) return FAILED;
    const student = await find(centreId, studentId);
    if (!student) return GONE;
    const prices = await centrePrices(centreId);
    const single = isSingle(prices);
    const pack = choice === "pack" && !single;
    await setPaid(centreId, month, student.id, choice ? { pack, amount: pack ? prices.pack : prices.solo } : null);
    return { ok: choice ? `${student.name} خلّص${single ? "" : pack ? " PACK" : " SANS PACK"}.` : `الخلاص ديال ${student.name} تحيد.` };
  });
}

export async function markAbsent(access: Access, studentId: string, day: string, absent: boolean): Promise<Result> {
  return run(access, TEAM, async (centreId) => {
    if (!isDay(day, todayInCasablanca())) return FAILED;
    const student = await find(centreId, studentId);
    if (!student) return GONE;
    await setAbsent(centreId, day, student.id, absent === true);
    return { ok: absent === true ? `${student.name} تسجل غايب.` : `الغياب ديال ${student.name} تحيد.` };
  });
}

export async function deleteStudent(access: Access, studentId: string): Promise<Result> {
  return run(access, TEAM, async (centreId) => {
    const student = await find(centreId, studentId);
    if (!student) return GONE;
    await removeStudentFiles(centreId, student.id);
    return { ok: `${student.name} تمسح.` };
  });
}

/* Réservé au propriétaire. */
export async function addCentre(name: string): Promise<Result> {
  await requireViewer();
  const clean = cleanName(String(name ?? ""));
  if (clean.length < 2) return { error: "كتب السمية ديال Centre." };
  try {
    const centres = await listCentres();
    if (centres.some((centre) => plainName(centre.name) === plainName(clean))) return { error: "هاد Centre كاين ديجا." };
    if (centres.length >= 30) return { error: "الحد هو 30." };
    const id = await createCentre(clean, centres);
    revalidatePath("/chouf", "layout");
    return { ok: `${clean} تزاد.`, id };
  } catch (error) {
    console.error("Centre :", error instanceof Error ? error.message : error);
    return FAILED;
  }
}
/** Une liste entière en un clic, dans un centre connu ou nouveau. Rejouée, elle n'ajoute rien deux fois. */
export async function importList(list: CentreList, into: string | null): Promise<Result> {
  await requireViewer();
  const name = cleanName(String(list?.name ?? ""));
  const names = (Array.isArray(list?.names) ? list.names : []).slice(0, MAX_STUDENTS).map((item) => cleanName(String(item))).filter((item) => item.length >= 2);
  const { month, price } = list ?? {};
  const paid = isMonth(month, todayInCasablanca()) && Number.isInteger(price) && price >= 0 && price <= MAX_PRICE;
  if (name.length < 2 || names.length === 0) return { error: "هاد الليستة ما كتتقراش." };
  try {
    const centres = await listCentres();
    const same = centres.find((centre) => (into ? centre.id === into : plainName(centre.name) === plainName(name)));
    if (into && !same) return FAILED;
    if (!same && centres.length >= 30) return { error: "الحد هو 30." };
    const id = same?.id ?? (await createCentre(name, centres));
    const known = new Map((await centreStudents(id)).map((student) => [plainName(student.name), student.id]));
    const seen = new Set(known.keys());
    const fresh = names.filter((item) => !seen.has(plainName(item)) && Boolean(seen.add(plainName(item))));
    if (known.size + fresh.length > MAX_STUDENTS) return { error: `الحد هو ${MAX_STUDENTS} تلميذ.` };
    const added = await addNames(id, fresh.map((item) => ({ name: item, check: false })), isOption(list.option) ? list.option : null);
    if (paid) {
      const old = await centrePrices(id);
      // Sans prix dans la liste : celui du centre, ou rien tant que le propriétaire ne l'a pas écrit.
      if (price && !old.pack && !old.solo) await setPrices(id, { pack: 0, solo: price });
      const kept = names.map((item) => known.get(plainName(item))).filter((item) => item !== undefined);
      await setAllPaid(id, month, [...new Set([...added, ...kept])], price || old.solo);
    }
    revalidatePath("/chouf", "layout");
    return { ok: `تزادو ${fresh.length}.`, id };
  } catch (error) {
    console.error("Centre :", error instanceof Error ? error.message : error);
    return FAILED;
  }
}
const OWNER: Opened["role"][] = ["chouf"];
export async function changeCentreName(access: Access, name: string): Promise<Result> {
  return run(access, OWNER, async (id) => {
    const clean = cleanName(String(name ?? ""));
    if (clean.length < 2) return { error: "كتب السمية ديال Centre." };
    await renameCentre(id, clean);
    return { ok: "السمية تبدلات." };
  });
}
export async function changePrices(access: Access, pack: number, solo: number): Promise<Result> {
  return run(access, OWNER, async (id) => {
    if (![pack, solo].every((price) => Number.isInteger(price) && price >= 0 && price <= MAX_PRICE) || solo === 0) return { error: "كتب الثمن بالأرقام." };
    await setPrices(id, { pack, solo });
    return { ok: "الثمن تسجّل. اللي خلصو من قبل بقاو بالثمن القديم." };
  });
}
/** Avec un texte : le mot de passe choisi. Sans texte : un nouveau au hasard. */
export async function newPassword(access: Access, role: "staff" | "eleve", text?: string): Promise<Result> {
  return run(access, OWNER, async (id) => {
    if (role !== "staff" && role !== "eleve") return FAILED;
    const chosen = text === undefined ? undefined : plainPassword(String(text));
    if (chosen !== undefined) {
      if (!isPassword(chosen)) return { error: "دير من 6 حتى 30: حروف بالفرونسي وأرقام." };
      const centre = (await listCentres()).find((item) => item.id === id);
      if (centre && passwords(centre)[role === "staff" ? "eleve" : "staff"] === chosen) return { error: "دير مودباس آخر: هادا ديجا خدام فالكونط الآخر." };
    }
    await changePassword(id, role, chosen);
    return { ok: "المودباس تبدّل. القديم ما بقاش خدام." };
  });
}
export async function removeCentre(access: Access): Promise<Result> {
  return run(access, OWNER, async (id) => {
    if ((await centreStudents(id)).length > 0) return { error: "مسح التلامذ ديالو هو الأول." };
    await hideCentre(id);
    return { ok: "تمسح." };
  });
}
