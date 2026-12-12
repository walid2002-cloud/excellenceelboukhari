"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Search, X } from "lucide-react";
import { studentCode } from "@/lib/format";

type FoundStudent = {
  id: string;
  firstName: string;
  lastName: string;
  parentPhone: string | null;
  levelCode: string;
  levelColor: string;
};

export type PaletteLink = { href: string; label: string };

type Item =
  | { kind: "student"; key: string; href: string; student: FoundStudent }
  | { kind: "page"; key: string; href: string; label: string };

export const OPEN_PALETTE_EVENT = "ee:open-search";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function CommandPalette({
  links,
  canSearchStudents,
  placeholder,
  triggerLabel,
}: {
  links: PaletteLink[];
  canSearchStudents: boolean;
  placeholder: string;
  triggerLabel: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<FoundStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [isMac, setIsMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const trimmed = query.trim();

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setStudents([]);
    setCursor(0);
  }, []);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    function onOpen() {
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    if (!open || !canSearchStudents || trimmed.length < 2) {
      setStudents([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/students/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((data: { students?: FoundStudent[] }) => {
          setStudents((data.students ?? []).slice(0, 8));
          setLoading(false);
        })
        .catch((error: unknown) => {
          if ((error as Error).name !== "AbortError") setLoading(false);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, trimmed, canSearchStudents]);

  const items = useMemo<Item[]>(() => {
    const q = normalize(trimmed);
    const pages = links
      .filter((link) => !q || normalize(link.label).includes(q))
      .slice(0, q ? 4 : links.length)
      .map<Item>((link) => ({ kind: "page", key: `p:${link.href}`, href: link.href, label: link.label }));
    const found = students.map<Item>((student) => ({
      kind: "student",
      key: `s:${student.id}`,
      href: `/eleves/${student.id}`,
      student,
    }));
    return [...found, ...pages];
  }, [links, students, trimmed]);

  useEffect(() => {
    setCursor(0);
  }, [trimmed, students.length]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  function go(item: Item | undefined) {
    if (!item) return;
    close();
    router.push(item.href);
  }

  function onInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((value) => Math.min(value + 1, Math.max(items.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((value) => Math.max(value - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(items[cursor]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  const studentCount = items.filter((item) => item.kind === "student").length;

  return (
    <>
      <button type="button" className="cmdk-trigger" onClick={() => setOpen(true)} aria-label={triggerLabel}>
        <Search size={15} aria-hidden="true" />
        <span className="cmdk-trigger-text">{triggerLabel}</span>
        <kbd className="cmdk-kbd">{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>

      {open ? (
        <div className="cmdk-overlay" onMouseDown={close}>
          <div
            className="cmdk-panel"
            role="dialog"
            aria-modal="true"
            aria-label={triggerLabel}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="cmdk-input-row">
              <Search size={18} aria-hidden="true" className="cmdk-input-icon" />
              <input
                ref={inputRef}
                className="cmdk-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onInputKey}
                placeholder={placeholder}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="cmdk-close" onClick={close} aria-label="Fermer">
                <X size={16} />
              </button>
            </div>

            <ul className="cmdk-list" ref={listRef} role="listbox">
              {canSearchStudents && trimmed.length >= 2 && loading && studentCount === 0 ? (
                <li className="cmdk-empty">Recherche…</li>
              ) : null}
              {canSearchStudents && trimmed.length >= 2 && !loading && studentCount === 0 ? (
                <li className="cmdk-empty">Aucun élève trouvé pour « {trimmed} ».</li>
              ) : null}
              {items.map((item, index) => {
                const firstPage = item.kind === "page" && (index === 0 || items[index - 1].kind !== "page");
                return (
                  <li key={item.key} role="presentation">
                    {index === 0 && item.kind === "student" ? <p className="cmdk-group">Élèves</p> : null}
                    {firstPage ? <p className="cmdk-group">Aller à</p> : null}
                    <button
                      type="button"
                      role="option"
                      aria-selected={index === cursor}
                      data-index={index}
                      className={index === cursor ? "cmdk-item active" : "cmdk-item"}
                      onMouseMove={() => setCursor(index)}
                      onClick={() => go(item)}
                    >
                      {item.kind === "student" ? (
                        <>
                          <span
                            className="cmdk-level"
                            style={{
                              background: item.student.levelColor,
                              color: item.student.levelCode === "3AC" || item.student.levelCode === "TCS" ? "#1b1764" : "#fff",
                            }}
                          >
                            {item.student.levelCode}
                          </span>
                          <span className="cmdk-item-main">
                            <strong>
                              {item.student.lastName} {item.student.firstName}
                            </strong>
                            <span className="cmdk-item-sub">
                              {studentCode(item.student.id, item.student.levelCode)}
                              {item.student.parentPhone ? ` · ${item.student.parentPhone}` : ""}
                            </span>
                          </span>
                        </>
                      ) : (
                        <span className="cmdk-item-main">
                          <strong>{item.label}</strong>
                        </span>
                      )}
                      {index === cursor ? <CornerDownLeft size={14} className="cmdk-enter" aria-hidden="true" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="cmdk-foot">
              <span><kbd>↑</kbd><kbd>↓</kbd> naviguer</span>
              <span><kbd>Entrée</kbd> ouvrir</span>
              <span><kbd>Échap</kbd> fermer</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
