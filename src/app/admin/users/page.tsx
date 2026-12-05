"use client";

import { useState, type FormEvent } from "react";
import { PageSkeleton } from "@/components/skeleton";
import { GlassButton } from "@/components/glass";
import { api, useLoad } from "@/lib/api";
import { useStore } from "@/lib/store";
import { SortTh, useSort } from "@/lib/sort";

interface U { id: string; name: string; email: string; phone: string | null; role: string; isActive: boolean }

const ROLES: [string, string][] = [["cashier", "Продавец"], ["storekeeper", "Кладовщик"], ["manager", "Менеджер"], ["owner", "Владелец"]];
/** В списке есть и покупатели: им можно выдать роль сотрудника, а сотруднику вернуть «Покупатель». */
const ALL_ROLES: [string, string][] = [...ROLES, ["customer", "Покупатель"]];

export default function UsersPage() {
  const { data, reload, error } = useLoad<{ users: U[] }>("/api/admin/users");
  const { notify } = useStore();
  const [err, setErr] = useState("");

  const { sorted, sort, toggle } = useSort(data?.users ?? [], { name: (u) => u.name, email: (u) => u.email, role: (u) => u.role, active: (u) => u.isActive });

  const patch = async (id: string, body: Record<string, unknown>) => {
    try { await api(`/api/admin/users/${id}`, { method: "PATCH", body }); notify("Сохранено. Сотруднику нужно войти заново"); setErr(""); reload(); }
    catch (e) { setErr((e as Error).message); }
  };
  const create = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await api("/api/admin/users", { body: { name: f.get("name"), email: f.get("email"), phone: f.get("phone") || undefined, role: f.get("role") } });
      notify("Доступ выдан: сотрудник входит через Google с этим email"); setErr(""); form.reset(); reload();
    } catch (x) { setErr((x as Error).message); }
  };

  if (!data && !error) return <PageSkeleton kind="table" cols={4} />;
  return (
    <>
      <h1 className="display">Пользователи</h1>
      <p className="small muted">Доступ выдаёт владелец. Укажите Google-аккаунт (email) сотрудника и роль: он войдёт через «Войти через Google» на сайте (страница «Профиль») и увидит кнопку «Перейти в кабинет». <b>Продавец</b>: касса и свои продажи. <b>Кладовщик</b>: приход, списание, инвентаризация (без цен). <b>Менеджер</b>: заказы, описания и фото, остатки (без цен и прибыли). <b>Владелец</b>: всё. Зарегистрировавшиеся покупатели тоже в списке: выберите им роль, и после повторного входа у них появится кнопка «Перейти в кабинет». Чтобы закрыть доступ, снимите галочку «Активен»: сессии сотрудника отзываются сразу.</p>
      {(error || err) && <p className="alert" role="alert">{error || err}</p>}
      <form className="glass-light card-pad stack" onSubmit={create}>
        <div className="form-grid">
          <div className="field"><label htmlFor="un">Имя</label><input id="un" name="name" className="input" required /></div>
          <div className="field"><label htmlFor="ue">Email (Google-аккаунт)</label><input id="ue" name="email" type="email" className="input" required /></div>
          <div className="field"><label htmlFor="up">Телефон</label><input id="up" name="phone" className="input" /></div>
          <div className="field"><label htmlFor="ur">Роль</label><select id="ur" name="role" className="input" defaultValue="cashier">{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        </div>
        <GlassButton type="submit">Выдать доступ</GlassButton>
      </form>
      <div className="glass-light card-pad table-wrap">
        <table className="tbl">
          <thead><tr><SortTh k="name" sort={sort} toggle={toggle}>Имя</SortTh><SortTh k="email" sort={sort} toggle={toggle}>Email</SortTh><SortTh k="role" sort={sort} toggle={toggle}>Роль</SortTh><SortTh k="active" sort={sort} toggle={toggle}>Статус</SortTh></tr></thead>
          <tbody>
            {sorted.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name}</b></td><td>{u.email}</td>
                <td><select className="input" aria-label={`Роль: ${u.name}`} value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })}>{ALL_ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                <td><label className="row-gap small"><input type="checkbox" checked={u.isActive} onChange={(e) => patch(u.id, { isActive: e.target.checked })} /> Активен</label></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
