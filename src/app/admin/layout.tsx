"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, ClipboardList, History, LogOut, Package, PackagePlus, ReceiptText, Settings, ShoppingCart, Store, Trash2, Users, Warehouse } from "lucide-react";
import { api } from "@/lib/api";
import { MeCtx, type Me, type Role } from "@/lib/me";
import { signOutClient } from "@/lib/firebase-client";
import { PageSkeleton, Skeleton } from "@/components/skeleton";

const ROLE_RU: Record<Role, string> = { owner: "Владелец", manager: "Менеджер", storekeeper: "Кладовщик", cashier: "Продавец", customer: "Покупатель" };
const STAFF: Role[] = ["owner", "manager", "storekeeper", "cashier"];

const LINKS: { href: string; label: string; icon: typeof Package; roles: Role[] }[] = [
  { href: "/admin", label: "Дашборд", icon: BarChart3, roles: STAFF },
  { href: "/admin/orders", label: "Заказы", icon: ClipboardList, roles: ["owner", "manager", "cashier"] },
  { href: "/admin/pos", label: "Касса", icon: ReceiptText, roles: ["owner", "manager", "cashier"] },
  { href: "/admin/products", label: "Товары и цены", icon: Package, roles: ["owner", "manager", "storekeeper"] },
  { href: "/admin/receipts", label: "Приход", icon: PackagePlus, roles: ["owner", "storekeeper"] },
  { href: "/admin/stock", label: "Остатки", icon: Warehouse, roles: STAFF },
  { href: "/admin/writeoffs", label: "Списания", icon: Trash2, roles: ["owner", "storekeeper"] },
  { href: "/admin/users", label: "Пользователи", icon: Users, roles: ["owner"] },
  { href: "/admin/settings", label: "Настройки", icon: Settings, roles: ["owner"] },
  { href: "/admin/audit", label: "Журнал", icon: History, roles: ["owner"] },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  // последний известный пользователь из sessionStorage: меню рисуется сразу, роль перепроверяется в фоне
  useEffect(() => { try { const c = sessionStorage.getItem("dd_me"); if (c) setMe((m) => m ?? JSON.parse(c)); } catch { /* нет доступа к хранилищу */ } }, []);
  const isLogin = path === "/admin/login";

  useEffect(() => {
    if (isLogin) return;
    api<{ user: Me }>("/api/auth/me").then((r) => { setMe(r.user); try { sessionStorage.setItem("dd_me", JSON.stringify(r.user)); } catch { /* ignore */ } }).catch(() => { try { sessionStorage.removeItem("dd_me"); } catch { /* ignore */ } setMe(null); router.replace("/admin/login"); });
  }, [isLogin, router]);

  if (isLogin) return <>{children}</>;
  if (!me) return (
    <div className="admin">
      <nav className="admin__nav glass-dark" aria-label="Загрузка меню">
        {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} h={36} r={12} style={{ margin: "10px 0", opacity: 0.5 }} />)}
      </nav>
      <div className="admin__main"><PageSkeleton /></div>
    </div>
  );

  const logout = async () => { await api("/api/auth/logout", { method: "POST", body: {} }); await signOutClient(); try { sessionStorage.removeItem("dd_me"); } catch { /* ignore */ } setMe(null); router.replace("/admin/login"); };
  const cur = (h: string) => (h === "/admin" ? path === "/admin" : path.startsWith(h)) ? "page" : undefined;

  return (
    <MeCtx.Provider value={me}>
      <div className="admin">
        <nav className="admin__nav glass-dark" aria-label="Админ-панель">
          <div className="brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" width={32} height={32} />
            <b>dada<span>_dom</span></b>
          </div>
          {LINKS.filter((l) => l.roles.includes(me.role)).map(({ href, label, icon: I }) => (
            <Link key={href} href={href} aria-current={cur(href)}><I size={18} strokeWidth={1.75} />{label}</Link>
          ))}
          <Link href="/"><Store size={18} strokeWidth={1.75} />На сайт</Link>
          <button onClick={logout}><LogOut size={18} strokeWidth={1.75} />Выйти</button>
          <div className="who">{me.name || me.email}<br />{ROLE_RU[me.role]}</div>
        </nav>
        <div className="admin__main">{children}</div>
      </div>
    </MeCtx.Provider>
  );
}
