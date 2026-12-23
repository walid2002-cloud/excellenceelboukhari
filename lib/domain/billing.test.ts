import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  amountForNewInstallment,
  computeTeacherShares,
  resolveAssignments,
  formatReceiptNumber,
  installmentBalance,
  payableShare,
  resolvePaymentAttempt,
} from "./billing";

const pack2bac = {
  enrollmentId: "e1",
  studentId: "s1",
  studentName: "Inès Démo",
  levelCode: "2BAC",
  planName: "Pack 3 matières",
  subjects: [
    { code: "MATH", name: "Mathématiques" },
    { code: "PC", name: "Physique-Chimie" },
    { code: "SVT", name: "SVT" },
  ],
  amountDue: 700,
  amountPaid: 700,
};

const teachers = [
  {
    studentId: "s1",
    subjectCode: "MATH",
    teacherId: "t1",
    teacherName: "Amina Bennani",
    groupId: "g1",
    groupName: "2BAC Maths",
  },
  {
    studentId: "s1",
    subjectCode: "PC",
    teacherId: "t2",
    teacherName: "Youssef El Amrani",
    groupId: "g2",
    groupName: "2BAC PC",
  },
  {
    studentId: "s1",
    subjectCode: "SVT",
    teacherId: "t3",
    teacherName: "Sara Kadiri",
    groupId: "g3",
    groupName: "2BAC SVT",
  },
];

const rules2bac = [
  { levelCode: "2BAC", subjectCode: "MATH", amount: 150, configured: true },
  { levelCode: "2BAC", subjectCode: "PC", amount: 150, configured: true },
  { levelCode: "2BAC", subjectCode: "SVT", amount: 150, configured: true },
];

describe("échéances", () => {
  it("passe en retard après l'échéance même si un acompte a été encaissé", () => {
    const result = installmentBalance({
      amountDue: 700,
      amountPaid: 200,
      dueDate: "2026-12-05",
      today: "2026-12-06",
    });
    expect(result.status).toBe("overdue");
    expect(result.remaining).toBe(500);
  });

  it("reste partiel avant l'échéance", () => {
    expect(
      installmentBalance({
        amountDue: 500,
        amountPaid: 100,
        dueDate: "2026-12-05",
        today: "2026-12-05",
      }).status,
    ).toBe("partial");
  });

  it("est soldé lorsque le reste tombe à zéro", () => {
    expect(
      installmentBalance({
        amountDue: 500,
        amountPaid: 500,
        dueDate: "2026-12-01",
        today: "2026-12-20",
      }).status,
    ).toBe("paid");
  });
});

describe("pack 2BAC", () => {
  it("verse 150 DH à chacun des trois professeurs pour un pack à 700 DH", () => {
    const lines = computeTeacherShares([pack2bac], teachers, rules2bac, "on_full_payment");
    expect(lines).toHaveLength(3);
    expect(lines.map((line) => line.calculated)).toEqual([150, 150, 150]);
    expect(lines.map((line) => line.payable)).toEqual([150, 150, 150]);
    expect(lines.reduce((sum, line) => sum + line.payable, 0)).toBe(450);
  });

  it("garde 150 DH pour une matière seule, sans pack", () => {
    const lines = computeTeacherShares(
      [
        {
          ...pack2bac,
          planName: "Mathématiques",
          subjects: [{ code: "MATH", name: "Mathématiques" }],
          amountDue: 250,
          amountPaid: 250,
        },
      ],
      teachers,
      rules2bac,
      "on_full_payment",
    );
    expect(lines).toEqual([
      expect.objectContaining({ subjectCode: "MATH", calculated: 150, payable: 150 }),
    ]);
  });

  it("respecte le moment où la part devient payable", () => {
    const partial = { ...pack2bac, amountPaid: 350 };
    const unpaid = { ...pack2bac, amountPaid: 0 };
    expect(payableShare(150, 700, 350, "on_full_payment")).toBe(0);
    expect(payableShare(150, 700, 350, "on_any_payment")).toBe(150);
    expect(payableShare(150, 700, 350, "prorata")).toBe(75);
    expect(payableShare(150, 700, 0, "on_enrollment")).toBe(150);
    expect(
      computeTeacherShares([partial], teachers, rules2bac, "on_full_payment").every(
        (line) => line.payable === 0 && line.calculated === 150,
      ),
    ).toBe(true);
    expect(
      computeTeacherShares([unpaid], teachers, rules2bac, "on_enrollment").every(
        (line) => line.payable === 150,
      ),
    ).toBe(true);
  });
});

describe("tarifs et historique", () => {
  it("ne recalcule pas une échéance déjà créée quand le catalogue change", () => {
    expect(
      amountForNewInstallment({
        existingAmount: 500,
        enrollmentSnapshot: 500,
        catalogPrice: 900,
      }),
    ).toBe(500);
    expect(
      amountForNewInstallment({
        existingAmount: null,
        enrollmentSnapshot: 600,
        catalogPrice: 900,
      }),
    ).toBe(600);
  });

  it("reprend les prix des photos dans la migration", () => {
    const sql = readFileSync("supabase/migrations/20261204180000_init.sql", "utf8");
    expect(sql).toContain("'Pack 4 matières', 'pack', 500");
    expect(sql).toContain("'Pack Français + Histoire-Géographie + Éducation islamique', 'pack', 600");
    expect(sql).toContain("'Pack 5 matières', 'pack', 1000");
    expect(sql).toContain("'Pack Français + Maths + Physique-Chimie', 'pack', 700");
    expect(sql).toContain("'Pack 3 matières', 'pack', 700");
    expect(sql).toContain("'Maths + Physique-Chimie', 'pack', 500");
    expect(sql).toContain("'Maths + SVT', 'pack', 500");
    expect(sql).toContain("'Physique-Chimie + SVT', 'pack', 500");
    expect(sql).toMatch(/2BAC[\s\S]*150 DH par professeur/);
    expect(sql).not.toMatch(/Tronc Commun Sciences', 'pack'/);
  });
});

describe("reçus", () => {
  it("numérote et reconnaît une tentative déjà enregistrée", () => {
    expect(formatReceiptNumber(2026, 15)).toBe("REC-2026-00015");
    const payment = { idempotencyKey: "abc", receipt: "REC-2026-00015" };
    expect(resolvePaymentAttempt(payment, "abc")).toEqual({ kind: "replay", payment });
    expect(resolvePaymentAttempt(null, "new")).toEqual({ kind: "create" });
  });
});

describe("cohérence des affectations et des parts mensuelles", () => {
  const fr = { ...pack2bac, levelCode: "1BAC", subjects: [{ code: "FR", name: "Français" }],
    amountDue: 300, amountPaid: 300 };
  const group = { groupId: "fr1", groupName: "Français", teacherId: "m", teacherName: "Mohcine", levelCode: "1BAC", subjectCode: "FR" };
  const other = { ...group, groupId: "fr3", levelCode: "3AC", teacherId: "a" };
  const rules = [{ levelCode: "1BAC", subjectCode: "FR", amount: 200, configured: true }];
  it("ne mélange pas les niveaux et ne choisit pas arbitrairement un groupe", () => {
    const second = { ...group, teacherId: "x", groupId: "fr2" };
    expect(resolveAssignments([fr], [], [group, second])).toHaveLength(0);
    expect(resolveAssignments([fr], [{ ...second, studentId: fr.studentId }], [group, second])[0].teacherId).toBe("x");
    expect(resolveAssignments([{ ...fr, levelCode: "3AC" }], [], [group, other])[0].teacherId).toBe("a");
  });
  it("65 inscrits, cinq sans groupe, un doublon de matière, un retard", () => {
    const rows = Array.from({ length: 65 }, (_, i) => ({
      ...fr, studentId: String(i), enrollmentId: String(i), amountPaid: i === 64 ? 0 : 300,
    }));
    rows.push({ ...rows[0], enrollmentId: "pack" });
    const links = resolveAssignments(rows, rows.slice(0, 60).map(r => ({ ...group, studentId: r.studentId })), [other, group]);
    const lines = computeTeacherShares(rows, links, rules, "on_full_payment");
    expect(lines).toHaveLength(65);
    expect(lines.filter(line => line.teacherId === "m" && line.payable === 200)).toHaveLength(64);
    expect(lines.reduce((sum, line) => sum + line.payable, 0)).toBe(12800);
  });
});
