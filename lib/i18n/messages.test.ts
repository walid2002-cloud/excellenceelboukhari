import { describe, expect, it } from "vitest";
import { messages } from "./messages";

/** Liste les chemins de clés présents dans `a` mais absents de `b`. */
function missingKeys(a: Record<string, unknown>, b: Record<string, unknown>, path = ""): string[] {
  const out: string[] = [];
  for (const key of Object.keys(a)) {
    const left = a[key];
    const right = b?.[key];
    if (right === undefined) out.push(path + key);
    else if (left && typeof left === "object") {
      out.push(...missingKeys(left as Record<string, unknown>, right as Record<string, unknown>, `${path}${key}.`));
    }
  }
  return out;
}

describe("traductions", () => {
  it("le français et l'arabe ont exactement les mêmes clés", () => {
    expect(missingKeys(messages.fr, messages.ar)).toEqual([]);
    expect(missingKeys(messages.ar, messages.fr)).toEqual([]);
  });

  it("chaque bloc est dans la bonne langue", () => {
    expect(messages.fr.studentFile.deleteBtn).toBe("Supprimer l'élève");
    expect(messages.ar.studentFile.deleteBtn).toMatch(/[؀-ۿ]/);
  });
});
