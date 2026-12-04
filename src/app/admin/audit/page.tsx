"use client";

import { dt, useLoad } from "@/lib/api";
import { PageSkeleton } from "@/components/skeleton";
import { SortTh, useSort } from "@/lib/sort";

interface L { id: number; user: string; action: string; entity: string; entityId: number | null; before: unknown; after: unknown; createdAt: string }

const short = (v: unknown) => (v == null ? "" : JSON.stringify(v).slice(0, 120));

export default function AuditPage() {
  const { data, error } = useLoad<{ log: L[] }>("/api/admin/audit");
  const { sorted, sort, toggle } = useSort(data?.log ?? [], {
    when: (l) => new Date(l.createdAt).getTime(), user: (l) => l.user, action: (l) => l.action, before: (l) => short(l.before), after: (l) => short(l.after),
  }, { key: "when", dir: "desc" });
  if (!data && !error) return <PageSkeleton kind="table" cols={5} />;
  return (
    <>
      <h1 className="display">Журнал действий</h1>
      {error && <p className="alert">{error}</p>}
      <div className="glass-light card-pad table-wrap">
        <table className="tbl">
          <thead><tr><SortTh k="when" sort={sort} toggle={toggle}>Когда</SortTh><SortTh k="user" sort={sort} toggle={toggle}>Кто</SortTh><SortTh k="action" sort={sort} toggle={toggle}>Действие</SortTh><SortTh k="before" sort={sort} toggle={toggle}>Было</SortTh><SortTh k="after" sort={sort} toggle={toggle}>Стало</SortTh></tr></thead>
          <tbody>
            {sorted.map((l) => (
              <tr key={l.id}>
                <td className="num">{dt(l.createdAt)}</td><td>{l.user}</td><td>{l.action}{l.entityId != null && ` #${l.entityId}`}</td>
                <td className="small muted">{short(l.before)}</td><td className="small">{short(l.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
