"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Reveal, GlassButton, GlassInput } from "@/components/glass";
import { UserProfilePanel } from "@/components/product";
import { SignIn } from "@/components/SignIn";
import { ListSkeleton } from "@/components/skeleton";
import { api } from "@/lib/api";
import { fmt } from "@/lib/data";
import { useAccount, type Account } from "@/lib/account";
import { useStore } from "@/lib/store";

interface OrderRow { number: string; createdAt: string; statusLabel: string; total: number; items: string[] }

/** Вход и регистрация в одном: Google или SMS-код. Новый пользователь создаётся автоматически с ролью «Покупатель». */
function AuthBlock() {
  const { refresh } = useAccount();
  return (
    <section className="glass-light panel" style={{ padding: 28 }}>
      <h1 className="display h2" style={{ marginBottom: 8 }}>Вход или регистрация</h1>
      <p className="muted small" style={{ marginBottom: 16 }}>Пароль не нужен: войдите через Google или по коду из SMS. Новый аккаунт создастся сам.</p>
      <SignIn onDone={() => refresh()} />
    </section>
  );
}

function Orders() {
  const [rows, setRows] = useState<OrderRow[] | null>(null);
  useEffect(() => { api<{ orders: OrderRow[] }>("/api/account/orders").then((d) => setRows(d.orders)).catch(() => setRows([])); }, []);
  return (
    <section id="orders" className="glass-light panel" style={{ padding: 28 }}>
      <h2 className="display h2" style={{ marginBottom: 12 }}>История заказов</h2>
      {rows === null ? <ListSkeleton rows={2} /> : rows.length === 0 ? (
        <p className="muted">Заказов пока нет. Оформленные после входа заказы появятся здесь.</p>
      ) : rows.map((o) => (
        <div key={o.number} className="order-row">
          <div>
            <b>№ {o.number}</b>
            <div className="small muted">{new Date(o.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}</div>
            <div className="small muted">{o.items.join(", ")}</div>
          </div>
          <div className="small muted" style={{ alignSelf: "center" }}>{o.statusLabel}</div>
          <b style={{ alignSelf: "center" }}>{fmt(o.total)}</b>
        </div>
      ))}
    </section>
  );
}

function Details({ account }: { account: Account }) {
  const { setAccount } = useAccount();
  const { notify } = useStore();
  const [f, setF] = useState({ name: account.name, phone: account.phone ?? "", address: account.address ?? "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { setAccount((await api<{ customer: Account }>("/api/account/me", { method: "PATCH", body: f })).customer); notify("Профиль сохранён"); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <section id="details" className="glass-light panel" style={{ padding: 28 }}>
      <h2 className="display h2" style={{ marginBottom: 12 }}>Мои данные</h2>
      <form onSubmit={save} className="stack" noValidate>
        <p className="small muted">{account.email ? `Email: ${account.email}` : `Телефон входа: ${account.phone}`}</p>
        <GlassInput id="p-name" label="Имя" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <GlassInput id="p-phone" label="Телефон" type="tel" inputMode="tel" autoComplete="tel" placeholder="+996" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <GlassInput id="p-addr" label="Адрес доставки" autoComplete="street-address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} error={err} />
        <GlassButton type="submit" disabled={busy || !f.name.trim()}>{busy ? "Сохраняем…" : "Сохранить"}</GlassButton>
      </form>
    </section>
  );
}

export default function ProfilePage() {
  const { account } = useAccount();
  return (
    <div className="page">
      <Reveal className="profile">
        <UserProfilePanel expanded />
        <div className="stack">
          {account === undefined ? <ListSkeleton rows={3} /> : account === null ? <AuthBlock /> : (<><Details account={account} /><Orders /></>)}
        </div>
      </Reveal>
    </div>
  );
}
