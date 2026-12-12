"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { studentCode } from "@/lib/format";

type FoundStudent = {
  id: string;
  firstName: string;
  lastName: string;
  parentPhone: string | null;
  levelCode: string;
  levelColor: string;
};

export function GlobalStudentSearch() {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<FoundStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const trimmed = query.trim();

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(trimmed), 180);
    return () => clearTimeout(timer);
  }, [trimmed]);

  useEffect(() => {
    if (debounced.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    fetch(`/api/students/search?q=${encodeURIComponent(debounced)}`, { signal: controller.signal })
      .then((response) => response.json())
      .then((data: { students: FoundStudent[] }) => {
        setResults(data.students ?? []);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if ((error as Error).name !== "AbortError") setLoading(false);
      });
    return () => controller.abort();
  }, [debounced]);

  return (
    <div className="global-student-search">
      <form className="global-search-bar" onSubmit={(event) => event.preventDefault()}>
        <div className="global-search-input-wrap">
          <Search size={16} className="global-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="global-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Chercher un élève : nom, téléphone ou identifiant (ex. c001)…"
            aria-label="Chercher un élève"
          />
          {trimmed ? (
            <button
              type="button"
              className="global-search-clear"
              onClick={() => setQuery("")}
              aria-label="Effacer la recherche"
            >
              <X size={15} />
            </button>
          ) : null}
        </div>
      </form>

      {trimmed.length === 1 ? (
        <p className="muted global-search-hint">Tapez encore un caractère : un nom, un téléphone ou un identifiant (ex. c001).</p>
      ) : null}

      {trimmed.length >= 2 ? (
        <div className="card global-search-results">
          {loading && results.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Recherche…</p>
          ) : results.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Aucun élève trouvé pour « {trimmed} ».</p>
          ) : (
            <ul className="global-search-list">
              {results.map((student) => (
                <li key={student.id} className="global-search-item">
                  <Link href={`/eleves/${student.id}`} className="global-search-link">
                    <span className="global-search-badge" style={{ background: student.levelColor }}>
                      {student.levelCode}
                    </span>
                    <span className="student-id-pill">{studentCode(student.id, student.levelCode)}</span>
                    <span className="global-search-name">
                      <strong>
                        {student.firstName} {student.lastName}
                      </strong>
                      {student.parentPhone ? <span className="muted"> · {student.parentPhone}</span> : null}
                    </span>
                  </Link>
                  <Link href={`/eleves/${student.id}`} className="btn-quiet">
                    Ouvrir
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
