import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { HttpError, bad, conflict, notFound } from "./http";
import { allocIds, available, col, dayKey, docRef, loadStates, saveState, S, T, ts, type ProductDoc, type Tx } from "./fs";
import { auditTx, getSetting, notify } from "./support";
import { db } from "./firebase";
import type { SessionUser } from "./auth";

export interface OrderInput {
  source: "site" | "instagram" | "whatsapp" | "store";
  customer?: { name: string; phone: string; address?: string };
  deliveryType: "delivery" | "pickup";
  address?: string;
  paymentMethod: "cash" | "qr" | "installment" | "finik";
  /** Скидка в сомах на строку; productId или slug — что-то одно. */
  items: { productId?: number; slug?: string; qty: number; discount?: number; meta?: string }[];
  /** uid покупателя с активной сессией: заказ попадёт в его историю. */
  uid?: string;
}

export interface OrderDoc {
  id: number; number: string; uid: string | null; customer: { name: string; phone: string; address?: string } | null;
  source: OrderInput["source"]; status: string; paymentMethod: string; paymentStatus: string; deliveryType: string; address: string | null;
  total: number; discount: number; sellerId: string | null; reserveUntil: Timestamp | null; createdAt: Timestamp; shippedAt: Timestamp | null;
  items: { productId: number; name: string; price: number; qty: number; discount: number; meta: string | null }[];
}

const FLOW: Record<string, string[]> = {
  new: ["confirmed", "awaiting_payment", "paid", "shipping", "delivered", "cancelled"],
  confirmed: ["awaiting_payment", "paid", "shipping", "delivered", "cancelled"],
  awaiting_payment: ["confirmed", "paid", "cancelled"],
  paid: ["shipping", "delivered", "cancelled"],
  shipping: ["delivered", "cancelled"],
  delivered: ["returned"],
};
export const STATUS_RU: Record<string, string> = {
  new: "Новый", confirmed: "Подтверждён", awaiting_payment: "Ожидает рассрочку / оплату", paid: "Оплачен",
  shipping: "Передан в доставку", delivered: "Выдан / доставлен", cancelled: "Отменён", returned: "Возврат",
};

/** Создание заказа: цены берутся из каталога, товар резервируется в транзакции. actor = null для сайта. */
export async function createOrder(input: OrderInput, actor: SessionUser | null) {
  if (!input.items.length) throw bad("Корзина пуста");
  if (input.source !== "site" && !actor) throw new HttpError(401, "Требуется вход");
  if (input.source === "store" && actor && !["owner", "manager", "cashier"].includes(actor.role)) throw new HttpError(403, "Офлайн-продажу оформляют владелец, менеджер и продавец");
  if (input.source === "site" && !input.customer) throw bad("Укажите имя и телефон");
  const limitPct = actor?.role === "owner" ? 100 : Number(await getSetting("seller_discount_limit_pct"));
  const hours = Number(await getSetting("installment_reserve_hours"));
  const installment = input.paymentMethod === "installment";
  if (installment) {
    if ((await getSetting("installment_enabled")) !== "1") throw bad("Рассрочка отключена");
  }

  // slug → id вне транзакции (запрос по полю); сама проверка и резерв идут уже в транзакции
  const ids = await Promise.all(input.items.map(async (it) => {
    if (it.productId) return it.productId;
    const s = await col("products").where("slug", "==", it.slug ?? "").limit(1).get();
    if (s.empty) throw bad("Товар недоступен");
    return (s.docs[0].data() as ProductDoc).id;
  }));
  const [id] = await allocIds("orders");
  const number = String(1000 + id);

  const created = await db().runTransaction(async (t) => {
    const states = await loadStates(t, ids);
    let total = 0, discountSum = 0;
    const lines: OrderDoc["items"] = [];
    input.items.forEach((it, i) => {
      if (!Number.isInteger(it.qty) || it.qty < 1) throw bad("Неверное количество");
      const st = states.get(ids[i])!;
      const p = st.p;
      if (p.salePrice == null || p.status === "archived") throw bad("Товар недоступен");
      if (input.source === "site" && !p.isPublished) throw bad(`«${p.nameRu}» недоступен для заказа`);
      if (installment && !p.installmentAllowed) throw bad(`«${p.nameRu}»: рассрочка недоступна`);
      const gross = p.salePrice * it.qty;
      const discount = Math.max(0, Math.min(T(it.discount ?? 0), gross));
      if (discount > (gross * limitPct) / 100) throw new HttpError(403, `Скидка превышает лимит ${limitPct}%`);
      if (available(st) < it.qty) throw conflict(`«${p.nameRu}»: нет в наличии в нужном количестве`);
      st.reserved += it.qty;
      lines.push({ productId: p.id, name: p.nameRu, price: p.salePrice, qty: it.qty, discount, meta: it.meta ?? null });
      total += gross - discount;
      discountSum += discount;
    });
    if (installment) {
      const min = Number(await getSetting("installment_min_amount"));
      if (S(total) < min) throw bad(`Минимальная сумма для рассрочки — ${min} сом`);
    }
    const order: OrderDoc = {
      id, number, uid: input.uid ?? null, customer: input.customer ? { ...input.customer, address: input.customer.address ?? input.address } : null,
      source: input.source, status: installment ? "awaiting_payment" : "new", paymentMethod: input.paymentMethod, paymentStatus: "unpaid",
      deliveryType: input.deliveryType, address: input.address || null, total, discount: discountSum, sellerId: actor?.id ?? null,
      reserveUntil: installment ? ts(new Date(Date.now() + hours * 3600_000)) : null, createdAt: ts(), shippedAt: null, items: lines,
    };
    t.set(docRef("orders", id), order);
    states.forEach((st) => saveState(t, st));
    auditTx(t, actor?.id ?? null, "order.create", "order", id, null, { number, total: S(total), source: input.source });
    return { total, lines, installment };
  });

  notify(`Новый заказ №${number} (${input.source}) на ${S(created.total)} сом${created.installment ? " — РАССРОЧКА, оформить через М-Бизнес" : ""}: ${created.lines.map((l) => `${l.name}×${l.qty}`).join(", ")}`);
  return { id, number, total: S(created.total) };
}

/** Изменения статистики дня (по времени Бишкека): выручка, себестоимость, число заказов и проданных единиц. */
function dailyStats(t: Tx, when: Date, d: { revenue: number; cost: number; orders: number; units: number }) {
  t.set(docRef("dailyStats", dayKey(when)), {
    revenue: FieldValue.increment(d.revenue), cost: FieldValue.increment(d.cost), profit: FieldValue.increment(d.revenue - d.cost),
    ordersCount: FieldValue.increment(d.orders), itemsSold: FieldValue.increment(d.units), updatedAt: ts(),
  }, { merge: true });
}

/** Смена статуса. Остаток списывается при выдаче, себестоимость фиксируется в orderCosts (видит только владелец). */
export async function setOrderStatus(id: number, status: string, actor: SessionUser | null, opts: { returnToStock?: boolean } = {}) {
  return db().runTransaction(async (t) => {
    const snap = await t.get(docRef("orders", id));
    if (!snap.exists) throw notFound();
    const o = snap.data() as OrderDoc;
    if (!FLOW[o.status]?.includes(status)) throw conflict(`Нельзя перейти из «${STATUS_RU[o.status]}» в «${STATUS_RU[status] ?? status}»`);
    if (actor && (status === "returned" || status === "cancelled") && !["owner", "manager"].includes(actor.role)) throw new HttpError(403, "Отмену и возврат оформляют владелец и менеджер");
    const states = await loadStates(t, o.items.map((i) => i.productId));
    const costSnap = status === "returned" ? await t.get(docRef("orderCosts", id)) : null;
    const data: Record<string, unknown> = { status };

    if (status === "delivered") {
      const costs: { productId: number; cost: number }[] = [];
      let revenue = 0, cost = 0, units = 0;
      for (const it of o.items) {
        const st = states.get(it.productId)!;
        if (st.qty < it.qty) throw conflict(`«${it.name}»: на складе меньше, чем в заказе`);
        st.qty -= it.qty;
        st.reserved = Math.max(0, st.reserved - it.qty);
        costs.push({ productId: it.productId, cost: st.cost });
        revenue += it.price * it.qty - it.discount; cost += st.cost * it.qty; units += it.qty;
        t.set(col("movements").doc(), { productId: it.productId, type: "sale", qty: -it.qty, unitCost: st.cost, documentType: "order", documentId: id, userId: actor?.id ?? null, note: null, createdAt: ts() });
      }
      t.set(docRef("orderCosts", id), { items: costs, costTotal: cost, profit: revenue - cost, createdAt: ts() });
      dailyStats(t, new Date(), { revenue, cost, orders: 1, units });
      Object.assign(data, { shippedAt: ts(), paymentStatus: "paid", reserveUntil: null });
    } else if (status === "cancelled") {
      for (const it of o.items) { const st = states.get(it.productId)!; st.reserved = Math.max(0, st.reserved - it.qty); }
      data.reserveUntil = null;
    } else if (status === "returned") {
      const back = opts.returnToStock !== false;
      const costOf = new Map(((costSnap?.data()?.items as { productId: number; cost: number }[]) ?? []).map((c) => [c.productId, c.cost]));
      let revenue = 0, cost = 0, units = 0;
      for (const it of o.items) {
        const st = states.get(it.productId)!;
        const c = costOf.get(it.productId) ?? st.cost;
        t.set(col("movements").doc(), { productId: it.productId, type: "return", qty: it.qty, unitCost: c, documentType: "order", documentId: id, userId: actor?.id ?? null, note: null, createdAt: ts() });
        if (back) st.qty += it.qty;
        else t.set(col("movements").doc(), { productId: it.productId, type: "write_off", qty: -it.qty, unitCost: c, documentType: "order", documentId: id, userId: actor?.id ?? null, note: "Возврат с повреждением", createdAt: ts() });
        revenue += it.price * it.qty - it.discount; cost += c * it.qty; units += it.qty;
      }
      dailyStats(t, new Date(), { revenue: -revenue, cost: -cost, orders: -1, units: -units });
      data.paymentStatus = "refunded";
    } else if (status === "paid") {
      Object.assign(data, { paymentStatus: "paid", reserveUntil: null });
      t.set(col("payments").doc(), { orderId: id, provider: o.paymentMethod === "installment" ? "mbank" : o.paymentMethod, externalId: null, amount: o.total, status: "paid", createdAt: ts() });
    } else if (status === "confirmed") {
      data.reserveUntil = null;
    }
    states.forEach((st) => saveState(t, st));
    t.update(docRef("orders", id), data);
    auditTx(t, actor?.id ?? null, "order.status", "order", id, { status: o.status }, { status });
    return { ok: true };
  });
}

/** Снимает резерв у заявок на рассрочку, которые не оформили за отведённое время. */
let lastExpireCheck = 0;
export async function expireReservations() {
  // вызывается при каждом открытии дашборда и заказов; проверять чаще раза в минуту незачем
  if (Date.now() - lastExpireCheck < 60_000) return 0;
  lastExpireCheck = Date.now();
  const snap = await col("orders").where("reserveUntil", "<", ts()).get();
  const due = snap.docs.filter((d) => ["new", "awaiting_payment"].includes(d.data().status));
  for (const d of due) await setOrderStatus(d.data().id, "cancelled", null).catch(() => {});
  return due.length;
}

/** Оплата подтверждена вебхуком платёжной системы: заказ -> «Оплачен», платёж -> paid. Повторный вызов безопасен. amount в сомах. */
export async function markOrderPaid(externalId: string, amount: number, raw: unknown) {
  const done = await db().runTransaction(async (t) => {
    const ps = await t.get(docRef("payments", externalId));
    if (!ps.exists) return null;
    const pay = ps.data() as { orderId: number; amount: number; status: string };
    const os = await t.get(docRef("orders", pay.orderId));
    const order = os.data() as OrderDoc;
    if (pay.status === "paid") return { order, first: false, open: false };
    if (amount && T(amount) !== pay.amount) throw conflict(`Сумма оплаты ${amount} не совпадает с заказом ${S(pay.amount)}`);
    t.update(docRef("payments", externalId), { status: "paid", rawPayload: JSON.parse(JSON.stringify(raw ?? null)) });
    // заказ уже отменён по таймеру/вручную: деньги получены, решает человек, поэтому статус не трогаем
    const open = ["new", "awaiting_payment", "confirmed"].includes(order.status);
    if (open) {
      t.update(docRef("orders", pay.orderId), { status: "paid", paymentStatus: "paid", reserveUntil: null });
      auditTx(t, null, "order.status", "order", pay.orderId, { status: order.status }, { status: "paid", via: "finik" });
    }
    return { order, first: true, open };
  });
  if (!done?.first) return Boolean(done);
  notify(done.open
    ? `Заказ №${done.order.number} оплачен онлайн (Finik) на ${S(done.order.total)} сом`
    : `ВНИМАНИЕ: Finik получил оплату по заказу №${done.order.number}, но заказ уже в статусе «${STATUS_RU[done.order.status]}». Проверьте вручную`);
  return true;
}

/** Платёж не прошёл: фиксируем и снимаем резерв, заказ отменяется. */
export async function markPaymentFailed(externalId: string, status: string) {
  const ref = docRef("payments", externalId);
  const snap = await ref.get();
  const pay = snap.data() as { orderId: number; status: string } | undefined;
  if (!pay || pay.status !== "pending") return false;
  await ref.update({ status });
  await setOrderStatus(pay.orderId, "cancelled", null).catch(() => {});
  return true;
}
