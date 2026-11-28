"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

type Val = string | number | boolean | null | undefined;
export interface SortState { key: string; dir: "asc" | "desc" }

const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });

function compare(a: Val, b: Val) {
  const na = a == null || a === "", nb = b == null || b === "";
  if (na || nb) return na === nb ? 0 : na ? 1 : -1; // пустые всегда в конце
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

/** Сортировка строк таблицы по клику на заголовок: первый клик по возрастанию, второй по убыванию. */
export function useSort<T>(rows: T[], accessors: Record<string, (row: T) => Val>, initial?: SortState) {
  const [sort, setSort] = useState<SortState | null>(initial ?? null);
  const sorted = useMemo(() => {
    const get = sort && accessors[sort.key];
    if (!sort || !get) return rows;
    const sign = sort.dir === "asc" ? 1 : -1;
    // пустые значения остаются в конце при любом направлении
    return [...rows].sort((x, y) => {
      const a = get(x), b = get(y);
      if (a == null || a === "" || b == null || b === "") return compare(a, b);
      return sign * compare(a, b);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const toggle = (key: string) => setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  return { sorted, sort, toggle };
}

/** Заголовок столбца с кнопкой сортировки. */
export function SortTh({ k, sort, toggle, className, children }: { k: string; sort: SortState | null; toggle: (k: string) => void; className?: string; children: ReactNode }) {
  const on = sort?.key === k;
  const Icon = !on ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={className} aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className={`th-sort ${on ? "is-on" : ""}`} onClick={() => toggle(k)} title="Сортировать">
        <span>{children}</span><Icon size={13} aria-hidden />
      </button>
    </th>
  );
}
