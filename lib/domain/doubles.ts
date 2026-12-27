export type PaidRecord = {
  studentId: string; name: string; levelId: string; levelCode: string; active: boolean; createdAt: string;
  paymentId: string; amount: number; paidOn: string;
};
export type DoubleStudent = {
  /** La fiche gardée. */
  keepId: string;
  name: string;
  levelCode: string;
  amount: number;
  paidOn: string;
  /** Combien de fois l'élève est compté. */
  times: number;
  extras: { studentId: string; active: boolean; paymentIds: string[] }[];
  /** Argent compté en trop. */
  extra: number;
};

const nameKey = (name: string) =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter(Boolean).sort().join(" ");

/** Le même élève inscrit plusieurs fois : même nom, même niveau, même montant, même jour, mais des fiches différentes. */
export function doubleStudents(records: PaidRecord[]): DoubleStudent[] {
  const groups = new Map<string, PaidRecord[]>();
  for (const record of records) {
    const key = JSON.stringify([nameKey(record.name), record.levelId, record.paidOn, record.amount]);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups.values()].flatMap((group) => {
    const ids = [...new Set(group.map((record) => record.studentId))];
    if (ids.length < 2) return [];
    // On garde une fiche encore ouverte, sinon la première créée.
    const [keep] = [...group].sort((a, b) => Number(b.active) - Number(a.active) || a.createdAt.localeCompare(b.createdAt) || a.studentId.localeCompare(b.studentId));
    const extras = ids.filter((id) => id !== keep.studentId).map((studentId) => {
      const own = group.filter((record) => record.studentId === studentId);
      return { studentId, active: own[0].active, paymentIds: own.map((record) => record.paymentId) };
    });
    return [{
      keepId: keep.studentId, name: keep.name, levelCode: keep.levelCode, amount: keep.amount, paidOn: keep.paidOn, times: ids.length, extras,
      extra: extras.reduce((sum, item) => sum + item.paymentIds.length * keep.amount, 0),
    }];
  });
}
