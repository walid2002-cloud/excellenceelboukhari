import { formatDh } from "@/lib/format";
import type { InstallmentStatus } from "@/lib/domain/billing";

type BannerStudent = {
  subjects: string;
  monthly: number;
  paid: number;
  paymentStatus: InstallmentStatus | "none";
  free?: boolean;
};

type SubjectStat = { name: string; students: number; paid: number };

/** Regroupe les élèves par matière (une formule « Maths · SVT » compte dans les deux matières). */
export function subjectStats(students: BannerStudent[]): SubjectStat[] {
  const bySubject = new Map<string, SubjectStat>();
  for (const student of students) {
    const names = student.subjects
      .split("·")
      .map((name) => name.trim())
      .filter((name) => name && name !== "—");
    for (const name of new Set(names)) {
      const stat = bySubject.get(name) ?? { name, students: 0, paid: 0 };
      stat.students += 1;
      if (student.paymentStatus === "paid") stat.paid += 1;
      bySubject.set(name, stat);
    }
  }
  return [...bySubject.values()].sort((a, b) => b.students - a.students || a.name.localeCompare(b.name, "fr"));
}

export function LevelStatsBanner({
  title,
  subtitle,
  students,
  canSeeMoney,
}: {
  title: string;
  subtitle: string;
  students: BannerStudent[];
  canSeeMoney: boolean;
}) {
  const total = students.length;
  const paidCount = students.filter((student) => student.paymentStatus === "paid").length;
  const payers = students.filter((student) => !student.free).length;
  const unpaidCount = payers - paidCount;
  const collected = students.reduce((sum, student) => sum + student.paid, 0);
  const remaining = students.reduce((sum, student) => sum + Math.max(student.monthly - student.paid, 0), 0);
  const paidRate = payers > 0 ? Math.round((paidCount / payers) * 100) : 0;
  const subjects = subjectStats(students);

  return (
    <section className="lsb" aria-label={`أرقام ${title}`}>
      <div className="lsb-glow" aria-hidden />
      <div className="lsb-head">
        <div>
          <p className="lsb-kicker">أرقام الشهر</p>
          <p className="lsb-title">{subtitle}</p>
        </div>
        <div className="lsb-rate" title="التلامذ اللي خلصو كلشي هاد الشهر">
          <strong>{paidRate}%</strong>
          <span>خلصو</span>
        </div>
      </div>

      <div className="lsb-kpis">
        <div className="lsb-kpi">
          <span>التلامذ</span>
          <strong>{total}</strong>
        </div>
        <div className="lsb-kpi">
          <span>خلصو</span>
          <strong>{paidCount}</strong>
        </div>
        <div className="lsb-kpi">
          <span>ما خلصوش</span>
          <strong>{unpaidCount}</strong>
        </div>
        {canSeeMoney ? (
          <>
            <div className="lsb-kpi">
              <span>خلّص</span>
              <strong>{formatDh(collected)}</strong>
            </div>
            <div className="lsb-kpi">
              <span>باقي يتخلّص</span>
              <strong>{formatDh(remaining)}</strong>
            </div>
          </>
        ) : null}
      </div>
      <div className="lsb-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={paidRate} aria-label="شحال فالمية خلصو">
        <span style={{ width: `${paidRate}%` }} />
      </div>

      {subjects.length > 0 ? (
        <>
          <p className="lsb-section">شحال من تلميذ فكل مادة</p>
          <div className="lsb-subjects">
            {subjects.map((subject) => {
              const share = total > 0 ? Math.round((subject.students / total) * 100) : 0;
              return (
                <div key={subject.name} className="lsb-subject">
                  <div className="lsb-subject-top">
                    <span className="lsb-subject-name">{subject.name}</span>
                    <strong>{subject.students}</strong>
                  </div>
                  <div className="lsb-bar" aria-hidden>
                    <span style={{ width: `${share}%` }} />
                  </div>
                  <p className="lsb-subject-meta">
                    {share}٪ من المستوى · {subject.paid} تخلّص
                  </p>
                </div>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}
