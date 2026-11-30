import ExcelJS from "exceljs";
import { col, dateOf, dayKey, docRef, S, ts } from "./fs";
import { listProducts } from "./products";
import { db } from "./firebase";
import type { OrderDoc } from "./orders";
import type { SessionUser } from "./auth";

export type Period = "today" | "week" | "month";

const DAYS: Record<Period, number> = { today: 1, week: 7, month: 30 };
/** Ключи дней периода по времени Бишкека: от самого раннего до сегодняшнего. */
const dayKeys = (p: Period) => Array.from({ length: DAYS[p] }, (_, i) => dayKey(new Date(Date.now() - (DAYS[p] - 1 - i) * 86400_000)));
const startOf = (p: Period) => new Date(`${dayKeys(p)[0]}T00:00:00+06:00`);

/** Дашборд. Себестоимость и прибыль: только владельцу; продавец видит только свои продажи. Данные берутся из dailyStats (до 30 документов). */
export async function dashboard(user: SessionUser, period: Period) {
  const keys = dayKeys(period);
  const owner = user.role === "owner";
  let revenue = 0, cost = 0, units = 0, orders = 0;
  const series: { date: string; revenue: number; profit?: number }[] = [];

  if (user.role === "cashier") {
    const from = startOf(period);
    const snap = await col("orders").where("sellerId", "==", user.id).get();
    const mine = snap.docs.map((d) => d.data() as OrderDoc).filter((o) => o.status === "delivered" && (dateOf(o.shippedAt)?.getTime() ?? 0) >= from.getTime());
    const byDay = new Map(keys.map((k) => [k, 0]));
    for (const o of mine) {
      const rev = o.items.reduce((n, i) => n + i.price * i.qty - i.discount, 0);
      revenue += rev; orders++; units += o.items.reduce((n, i) => n + i.qty, 0);
      const k = dayKey(dateOf(o.shippedAt)!);
      byDay.set(k, (byDay.get(k) ?? 0) + rev);
    }
    byDay.forEach((v, k) => series.push({ date: k, revenue: Math.round(S(v)) }));
  } else {
    const snaps = await db().getAll(...keys.map((k) => docRef("dailyStats", k)));
    snaps.forEach((s, i) => {
      const d = s.data() ?? {};
      revenue += d.revenue ?? 0; cost += d.cost ?? 0; units += d.itemsSold ?? 0; orders += d.ordersCount ?? 0;
      series.push({ date: keys[i], revenue: Math.round(S(d.revenue ?? 0)), ...(owner ? { profit: Math.round(S((d.revenue ?? 0) - (d.cost ?? 0))) } : {}) });
    });
  }

  const out: Record<string, unknown> = {
    period, revenue: Math.round(S(revenue)), units, orders, avgCheck: orders ? Math.round(S(revenue) / orders) : 0, series,
  };
  if (owner) {
    out.cost = Math.round(S(cost));
    out.profit = Math.round(S(revenue - cost));
    out.margin = revenue ? Math.round(((revenue - cost) / revenue) * 1000) / 10 : 0;
  }

  if (user.role !== "cashier") {
    const rows = (await listProducts(owner)).filter((r) => r.p.status !== "archived");
    const [newOrders, inst] = await Promise.all([
      col("orders").where("status", "==", "new").count().get(),
      col("orders").where("status", "==", "awaiting_payment").get(),
    ]);
    out.newOrders = newOrders.data().count;
    out.installmentRequests = inst.docs.filter((d) => d.data().paymentMethod === "installment").length;
    out.awaitingPrice = rows.filter((r) => r.p.salePrice == null && r.qty > 0).map((r) => ({ id: r.p.id, name: r.p.nameRu, qty: r.qty }));
    out.lowStock = rows.filter((r) => r.p.minQty > 0 && r.qty - r.reserved < r.p.minQty).map((r) => ({ id: r.p.id, name: r.p.nameRu, available: r.qty - r.reserved, min: r.p.minQty }));
    if (owner) out.stockValue = Math.round(S(rows.reduce((n, r) => n + r.qty * r.cost, 0)));
  }
  return out;
}

export async function stockList(user: SessionUser) {
  const owner = user.role === "owner";
  const [rows, cats] = await Promise.all([listProducts(owner), col("categories").get()]);
  const catName = new Map(cats.docs.map((c) => [c.data().id as number, c.data().nameRu as string]));
  return rows
    .filter((r) => r.p.status !== "archived")
    .sort((a, b) => a.p.nameRu.localeCompare(b.p.nameRu, "ru"))
    .map(({ p, qty, reserved, cost }) => ({
      id: p.id, sku: p.sku, name: p.nameRu, category: catName.get(p.categoryId) ?? "—", stock: qty, reserved,
      available: qty - reserved, min: p.minQty, status: p.status, salePrice: p.salePrice == null ? null : S(p.salePrice),
      retailSum: p.salePrice != null ? S(p.salePrice * qty) : null,
      ...(owner ? { cost: S(cost), costSum: Math.round(S(cost * qty)) } : {}),
    }));
}

/** Продажи и прибыль по товарам за период (владелец). Себестоимость берётся из orderCosts. */
export async function profitByProduct(period: Period) {
  const snap = await col("orders").where("shippedAt", ">=", ts(startOf(period))).get();
  const orders = snap.docs.map((d) => d.data() as OrderDoc).filter((o) => o.status === "delivered");
  const costSnaps = orders.length ? await db().getAll(...orders.map((o) => docRef("orderCosts", o.id))) : [];
  const map = new Map<number, { name: string; qty: number; revenue: number; cost: number }>();
  orders.forEach((o, i) => {
    const costOf = new Map(((costSnaps[i].data()?.items as { productId: number; cost: number }[]) ?? []).map((c) => [c.productId, c.cost]));
    for (const it of o.items) {
      const r = map.get(it.productId) ?? { name: it.name, qty: 0, revenue: 0, cost: 0 };
      r.qty += it.qty; r.revenue += S(it.price * it.qty - it.discount); r.cost += S((costOf.get(it.productId) ?? 0) * it.qty);
      map.set(it.productId, r);
    }
  });
  return [...map.values()].map((r) => ({ ...r, profit: r.revenue - r.cost, margin: r.revenue ? Math.round(((r.revenue - r.cost) / r.revenue) * 1000) / 10 : 0 })).sort((a, b) => b.profit - a.profit);
}

export async function toXlsx(sheet: string, rows: Record<string, unknown>[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheet);
  const cols = rows.length ? Object.keys(rows[0]) : ["Нет данных"];
  ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.max(14, c.length + 4) }));
  rows.forEach((r) => ws.addRow(r));
  ws.getRow(1).font = { bold: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
