type Part = { key: string; value: number };

/** De chaque 100 dirhams entrés : ce qui part en dépenses, en salaires, et ce qui reste. */
export function MoneyRing({ income, charges, salaries, left }: { income: number; charges: number; salaries: number; left: number }) {
  // Un cercle n'a de sens que si tout est positif et tient dans ce qui est entré.
  if (income <= 0 || left < 0 || charges < 0 || salaries < 0) return null;
  const parts: Part[] = [{ key: "win", value: left }, { key: "pay", value: salaries }, { key: "out", value: charges }];
  const kept = Math.round((left / income) * 100);
  const drawn = parts.filter((part) => part.value > 0);
  const gap = drawn.length > 1 ? 1.4 : 0;
  let start = 0;
  return (
    <figure className="ch-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {drawn.map((part, index) => {
          const size = (part.value / income) * 100;
          const from = start;
          start += size;
          return (
            <circle key={part.key} className={`is-${part.key}`} cx="60" cy="60" r="50" pathLength={100}
              style={{ "--len": Math.max(0.6, size - gap), "--i": index } as React.CSSProperties}
              transform={`rotate(${-90 + from * 3.6} 60 60)`} />
          );
        })}
      </svg>
      <figcaption>
        <span>من كل 100 درهم</span>
        <strong>{kept}</strong>
        <span>كتبقى ليك</span>
      </figcaption>
    </figure>
  );
}
