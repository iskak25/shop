"use client";

import type { CSSProperties } from "react";
import { useNetworkBusy } from "@/lib/api";

/** Серый блок с бегущим бликом. Размеры задаются стилем или классами. */
export function Skeleton({ w, h = 14, r, className = "", style }: { w?: number | string; h?: number | string; r?: number | string; className?: string; style?: CSSProperties }) {
  return <span className={`skel ${className}`} aria-hidden style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

/** Строки таблицы: имитация списка, пока данные грузятся. */
export function TableSkeleton({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="glass-light card-pad table-wrap" role="status" aria-label="Загрузка">
      <table className="tbl">
        <thead><tr>{Array.from({ length: cols }, (_, i) => <th key={i}><Skeleton w={60 + ((i * 17) % 40)} h={12} /></th>)}</tr></thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>{Array.from({ length: cols }, (_, c) => <td key={c}><Skeleton w={`${45 + ((r * 7 + c * 13) % 45)}%`} /></td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="glass-light card-pad" role="status" aria-label="Загрузка">
      <div className="tiles">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="tile"><Skeleton w="55%" h={12} /><Skeleton w="70%" h={26} r={8} style={{ marginTop: 8 }} /></div>
        ))}
      </div>
    </div>
  );
}

export function FormSkeleton({ fields = 5 }: { fields?: number }) {
  return (
    <div className="glass-light card-pad stack" role="status" aria-label="Загрузка">
      {Array.from({ length: fields }, (_, i) => <div key={i} className="stack" style={{ gap: 6 }}><Skeleton w={120} h={12} /><Skeleton h={44} r={14} /></div>)}
    </div>
  );
}

/** Каркас страницы админки: заголовок + содержимое нужного вида. */
export function PageSkeleton({ kind = "table", cols, rows }: { kind?: "table" | "cards" | "form"; cols?: number; rows?: number }) {
  return (
    <>
      <Skeleton w={240} h={34} r={10} style={{ marginBottom: 18 }} />
      {kind === "cards" && (<><CardsSkeleton /><div style={{ height: 16 }} /><Skeleton h={220} r={22} /></>)}
      {kind === "form" && <FormSkeleton />}
      {kind === "table" && <TableSkeleton cols={cols} rows={rows} />}
    </>
  );
}

/** Каркас витрины: сетка карточек товаров. */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid" role="status" aria-label="Загрузка">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="stack" style={{ gap: 10 }}>
          <Skeleton h={200} r={22} /><Skeleton w="80%" /><Skeleton w="40%" h={18} />
        </div>
      ))}
    </div>
  );
}

/** Каркас списка заказов/строк в профиле. */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="stack" role="status" aria-label="Загрузка">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={72} r={18} />)}
    </div>
  );
}

/** Тонкая полоса сверху: видно, что приложение что-то делает, при любой кнопке и любом запросе. */
export function TopProgress() {
  const busy = useNetworkBusy();
  return <div className={`topbar ${busy ? "is-on" : ""}`} role="progressbar" aria-hidden={!busy} aria-label="Загрузка" />;
}
