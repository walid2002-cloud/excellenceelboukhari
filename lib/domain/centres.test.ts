import { expect, it } from "vitest";
import { cleanPhone, encodeName, encodeOption, fullName, isPassword, latest, loginEmail, makeSlug, plainPassword, readLogin, readRecord, recordFile, toCentres, toStudents } from "./centres";

const T = 1767000000000;
const n = (at: number, id: string, name: string, check = false) => recordFile(T + at, id, "n", encodeName(name, check));

it("garde la dernière valeur de chaque information", () => {
  const files = [n(1, "student01", "أمل"), n(5, "student01", "أمل تجربة", true), recordFile(T + 2, "student01", "s", "0612345678"), recordFile(T + 3, "student01", "f", "jpg")];
  expect(toStudents(files.reverse())).toEqual([{ id: "student01", name: "أمل تجربة", check: true, phone: "0612345678", parentPhone: null, option: null, photo: `${T + 3}-student01` }]);
});

it("efface la photo, le numéro et l'élève", () => {
  const files = [n(1, "student01", "أمل"), recordFile(T + 2, "student01", "f", "jpg"), recordFile(T + 4, "student01", "f", "-"), recordFile(T + 2, "student01", "s", "0612345678"), recordFile(T + 3, "student01", "s", "-")];
  expect(toStudents(files)[0]).toMatchObject({ photo: null, phone: null });
  expect(toStudents([...files, recordFile(T + 9, "student01", "x", "1")])).toEqual([]);
  // Une photo arrivée après la suppression ne fait pas revenir l'élève.
  expect(toStudents([recordFile(T + 10, "student01", "f", "jpg")])).toEqual([]);
});

it("ignore un nom de fichier étranger et un centre incomplet ou supprimé", () => {
  expect(readRecord("../autre/x")).toBeNull();
  expect(latest(["n'importe quoi", ".emptyFolderPlaceholder"]).size).toBe(0);
  const keys = [recordFile(T, "centre01", "k", "a".repeat(32)), recordFile(T, "centre01", "e", "b".repeat(32)), recordFile(T, "centre01", "c", "x"), recordFile(T, "centre01", "t", "3")];
  expect(toCentres(keys)).toEqual([]);
  expect(toCentres([...keys, n(1, "centre01", "Centre X")])).toEqual([{ id: "centre01", name: "Centre X", staffPass: "a".repeat(32), studentPass: "b".repeat(32), slug: "x", theme: 3 }]);
  expect(toCentres([...keys, n(1, "centre01", "Centre X"), recordFile(T + 2, "centre01", "x", "1")])).toEqual([]);
});

it("lit les numéros marocains", () => {
  expect(["06 12 34 56 78", "+212 612-345678", "00212612345678", "٠٦١٢٣٤٥٦٧٨"].map(cleanPhone)).toEqual(Array(4).fill("0612345678"));
  expect(["", "123", "0912345678", "06123456789"].map(cleanPhone)).toEqual([null, null, null, null]);
});

it("donne une adresse à chaque centre et la relit", () => {
  expect(makeSlug("Centre X", [])).toBe("centrex");
  expect(makeSlug("Académie Été", [])).toBe("academie-ete");
  expect(makeSlug("النجاح", ["alnjah"])).toBe("alnjah2");
  expect(readLogin(` ${loginEmail("wijdane", "staff").toUpperCase()} `)).toEqual({ role: "staff", slug: "wijdane" });
  expect(readLogin(loginEmail("alnjah2", "eleve"))).toEqual({ role: "eleve", slug: "alnjah2" });
  expect(["admin@gmail.com", "admin@a.centre.com", "autre@wijdane.centre", "admin@../x.centre"].map(readLogin)).toEqual([null, null, null, null]);
});

it("accepte un mot de passe simple choisi à la main", () => {
  expect(plainPassword(" Exemple ٧ 8 ")).toBe("exemple78");
  expect(["exemple78", "court", "كلمةالسر", "a/../../b"].map(isPassword)).toEqual([true, false, false, false]);
});

it("garde l'option de l'élève : SVT, PC ou rien", () => {
  const option = (at: number, value: string) => recordFile(T + at, "student01", "o", value);
  const read = (...files: string[]) => toStudents([n(1, "student01", "أمل"), ...files])[0].option;
  expect([read(), read(option(2, encodeOption("svt"))), read(option(2, "svt"), option(3, "pc")), read(option(2, "pc"), option(3, encodeOption(null))), read(option(2, "autre"))]).toEqual([null, "svt", "pc", null, null]);
});

it("demande prénom et nom, en arabe ou en français", () => {
  expect(["  Prénom   D'Essai ", "تجربة التلميذ", "seul", "Test 123", "x@y z", ""].map(fullName)).toEqual(["Prénom D'Essai", "تجربة التلميذ", null, null, null, null]);
});
