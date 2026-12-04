import { bad, conflict, notFound } from "./http";
import { allocIds, available, col, docRef, loadStates, saveState, T, S, ts, type ProductState, type Tx } from "./fs";
import { auditTx, notify } from "./support";
import { db } from "./firebase";
import type { SessionUser } from "./auth";

export interface ReceiptInput {
  supplier?: string;
  invoiceNo?: string;
  extraCosts?: number;
  items: { productId: number; qty: number; purchasePrice: number }[];
}

interface ReceiptDoc {
  id: number; number: string; date: ReturnType<typeof ts>; supplierId: number | null; supplierName: string | null; invoiceNo: string | null;
  extraCosts: number; status: "draft" | "posted" | "cancelled"; createdBy: string; postedAt: ReturnType<typeof ts> | null;
  items: { productId: number; qty: number; purchasePrice: number; landedCost: number }[];
}

/** Запись в журнал движений склада (документ с автоматическим id). */
function movement(t: Tx, m: { productId: number; type: "receipt" | "sale" | "return" | "write_off" | "adjustment"; qty: number; unitCost: number; documentType: string; documentId?: number; userId: string | null; note?: string }) {
  t.set(col("movements").doc(), { ...m, documentId: m.documentId ?? null, note: m.note ?? null, createdAt: ts() });
}

export async function createReceipt(user: SessionUser, input: ReceiptInput) {
  if (!input.items.length) throw bad("Добавьте хотя бы одну позицию");
  const name = input.supplier?.trim();
  let supplierId: number | null = null;
  if (name) {
    const found = await col("suppliers").where("name", "==", name).limit(1).get();
    if (found.empty) {
      [supplierId] = await allocIds("suppliers");
      await docRef("suppliers", supplierId).set({ id: supplierId, name });
    } else supplierId = found.docs[0].data().id;
  }
  const [id] = await allocIds("receipts");
  const number = `ПР-${String(id).padStart(5, "0")}`;
  const doc: ReceiptDoc = {
    id, number, date: ts(), supplierId, supplierName: name || null, invoiceNo: input.invoiceNo || null, extraCosts: T(input.extraCosts ?? 0),
    status: "draft", createdBy: user.id, postedAt: null,
    items: input.items.map((i) => ({ productId: i.productId, qty: i.qty, purchasePrice: T(i.purchasePrice), landedCost: 0 })),
  };
  await db().runTransaction(async (t) => {
    const ps = await t.getAll(...[...new Set(input.items.map((i) => i.productId))].map((p) => docRef("products", p)));
    if (ps.some((p) => !p.exists)) throw notFound("Товар из прихода не найден");
    t.set(docRef("receipts", id), doc);
    auditTx(t, user.id, "receipt.create", "receipt", id, null, { number, items: input.items.length });
  });
  return { id, number };
}

/**
 * Проведение прихода одной транзакцией. Доп. расходы распределяются пропорционально сумме позиции,
 * себестоимость пересчитывается средневзвешенно: C = (Qold*Cold + Qin*Cin) / (Qold+Qin).
 */
export async function postReceipt(user: SessionUser, id: number) {
  const awaiting: string[] = [];
  const result = await db().runTransaction(async (t) => {
    awaiting.length = 0;
    const rs = await t.get(docRef("receipts", id));
    if (!rs.exists) throw notFound();
    const rc = rs.data() as ReceiptDoc;
    if (rc.status !== "draft") throw conflict("Документ уже проведён или отменён");
    if (user.role !== "owner" && rc.createdBy !== user.id) throw bad("Можно проводить только свои приходы");
    const states = await loadStates(t, rc.items.map((i) => i.productId));

    const sum = rc.items.reduce((n, i) => n + i.qty * i.purchasePrice, 0);
    const k = sum > 0 ? 1 + rc.extraCosts / sum : 1;
    const items = rc.items.map((it) => {
      const st = states.get(it.productId)!;
      const landed = Math.round(it.purchasePrice * k);
      const newQty = st.qty + it.qty;
      st.cost = Math.round((st.qty * st.cost + it.qty * landed) / newQty);
      st.qty = newQty;
      st.touched = true;
      if (st.p.salePrice == null) {
        st.p = { ...st.p, status: "awaiting_price", isPublished: false };
        awaiting.push(`${st.p.nameRu} ×${it.qty}`);
      }
      movement(t, { productId: it.productId, type: "receipt", qty: it.qty, unitCost: landed, documentType: "receipt", documentId: id, userId: user.id });
      return { ...it, landedCost: landed };
    });
    states.forEach((st) => saveState(t, st));
    t.update(docRef("receipts", id), { status: "posted", postedAt: ts(), items });
    auditTx(t, user.id, "receipt.post", "receipt", id, { status: "draft" }, { status: "posted" });
    return { number: rc.number };
  });
  notify(`Пришёл товар (${result.number}). ${awaiting.length ? "Ждёт цену: " + awaiting.join(", ") : "Все позиции с ценой"}`);
  return result;
}

/** Отмена проведённого прихода возможна, только если товар ещё на складе и не в резерве (сторно). */
export async function cancelReceipt(user: SessionUser, id: number) {
  return db().runTransaction(async (t) => {
    const rs = await t.get(docRef("receipts", id));
    if (!rs.exists) throw notFound();
    const rc = rs.data() as ReceiptDoc;
    if (rc.status === "cancelled") throw conflict("Уже отменён");
    if (user.role !== "owner" && rc.createdBy !== user.id) throw bad("Можно отменять только свои приходы");
    if (rc.status === "draft") {
      t.update(docRef("receipts", id), { status: "cancelled" });
      auditTx(t, user.id, "receipt.cancel", "receipt", id, { status: "draft" }, { status: "cancelled" });
      return { ok: true };
    }
    const states = await loadStates(t, rc.items.map((i) => i.productId));
    for (const it of rc.items) {
      const st = states.get(it.productId)!;
      if (available(st) < it.qty) throw conflict(`«${st.p.nameRu}»: часть товара уже продана или зарезервирована, отмена невозможна`);
      const left = st.qty - it.qty;
      st.cost = left > 0 ? Math.max(0, Math.round((st.qty * st.cost - it.qty * it.landedCost) / left)) : st.cost;
      st.qty = left;
      movement(t, { productId: it.productId, type: "receipt", qty: -it.qty, unitCost: it.landedCost, documentType: "receipt", documentId: id, userId: user.id, note: "Отмена прихода" });
    }
    states.forEach((st) => saveState(t, st));
    t.update(docRef("receipts", id), { status: "cancelled" });
    auditTx(t, user.id, "receipt.cancel", "receipt", id, { status: "posted" }, { status: "cancelled" });
    return { ok: true };
  });
}

interface WriteOffDoc { id: number; date: ReturnType<typeof ts>; reason: string; status: "pending" | "approved" | "rejected"; createdBy: string; approvedBy: string | null; items: { productId: number; qty: number }[] }

/** Списание: проверяет свободный остаток и пишет движение. Читает до записи, поэтому вызывается после loadStates. */
function applyWriteOff(t: Tx, wo: WriteOffDoc, states: Map<number, ProductState>, approverId: string) {
  for (const it of wo.items) {
    const st = states.get(it.productId)!;
    if (available(st) < it.qty) throw conflict(`«${st.p.nameRu}»: недостаточно свободного остатка для списания`);
    st.qty -= it.qty;
    movement(t, { productId: it.productId, type: "write_off", qty: -it.qty, unitCost: st.cost, documentType: "write_off", documentId: wo.id, userId: approverId, note: wo.reason });
  }
  states.forEach((st) => saveState(t, st));
}

/** Кладовщик создаёт заявку, владелец подтверждает; запись владельца проводится сразу. */
export async function createWriteOff(user: SessionUser, reason: string, items: { productId: number; qty: number }[]) {
  if (!items.length) throw bad("Добавьте позиции");
  const [id] = await allocIds("writeoffs");
  await db().runTransaction(async (t) => {
    const states = await loadStates(t, items.map((i) => i.productId));
    const wo: WriteOffDoc = { id, date: ts(), reason, status: user.role === "owner" ? "approved" : "pending", createdBy: user.id, approvedBy: user.role === "owner" ? user.id : null, items };
    t.set(docRef("writeoffs", id), wo);
    auditTx(t, user.id, "writeoff.create", "write_off", id, null, { reason, items });
    if (user.role === "owner") applyWriteOff(t, wo, states, user.id);
  });
  return { id };
}

export async function decideWriteOff(user: SessionUser, id: number, approve: boolean) {
  return db().runTransaction(async (t) => {
    const snap = await t.get(docRef("writeoffs", id));
    if (!snap.exists) throw notFound();
    const wo = snap.data() as WriteOffDoc;
    if (wo.status !== "pending") throw conflict("Заявка уже обработана");
    const states = approve ? await loadStates(t, wo.items.map((i) => i.productId)) : null;
    if (approve && states) applyWriteOff(t, wo, states, user.id);
    t.update(docRef("writeoffs", id), { status: approve ? "approved" : "rejected", approvedBy: user.id });
    auditTx(t, user.id, approve ? "writeoff.approve" : "writeoff.reject", "write_off", id, { status: "pending" }, { status: approve ? "approved" : "rejected" });
    return { ok: true };
  });
}

/** Инвентаризация: фактические остатки → корректировки (adjustment) с записью в журнал движений. */
export async function applyInventory(user: SessionUser, counts: { productId: number; actual: number }[]) {
  return db().runTransaction(async (t) => {
    const states = await loadStates(t, counts.map((c) => c.productId));
    const diffs: { productId: number; name: string; diff: number }[] = [];
    for (const c of counts) {
      const st = states.get(c.productId)!;
      if (c.actual < st.reserved) throw conflict(`«${st.p.nameRu}»: факт ${c.actual} меньше резерва ${st.reserved}`);
      const diff = c.actual - st.qty;
      if (!diff) continue;
      auditTx(t, user.id, "stock.adjust", "product", st.p.id, { stockQty: st.qty }, { stockQty: c.actual });
      st.qty = c.actual;
      movement(t, { productId: st.p.id, type: "adjustment", qty: diff, unitCost: st.cost, documentType: "inventory", userId: user.id, note: "Инвентаризация" });
      diffs.push({ productId: st.p.id, name: st.p.nameRu, diff });
    }
    states.forEach((st) => saveState(t, st));
    return { diffs };
  });
}

/** Владелец задаёт цену / публикацию (деньги наружу в сомах). Товар становится активным только с ценой. */
export async function setPrice(
  user: SessionUser,
  productId: number,
  d: { salePrice?: number | null; oldPrice?: number | null; isPublished?: boolean; installmentAllowed?: boolean },
) {
  return db().runTransaction(async (t) => {
    const [st] = [...(await loadStates(t, [productId])).values()];
    const p = st.p;
    const salePrice = d.salePrice === undefined ? p.salePrice : d.salePrice == null ? null : T(d.salePrice);
    const oldPrice = d.oldPrice === undefined ? p.oldPrice : d.oldPrice == null ? null : T(d.oldPrice);
    const isPublished = (d.isPublished ?? p.isPublished) && salePrice != null;
    const status = p.status === "archived" ? "archived" : salePrice == null ? (st.qty > 0 ? "awaiting_price" : "draft") : "active";
    t.update(docRef("products", productId), { salePrice, oldPrice, isPublished, installmentAllowed: d.installmentAllowed ?? p.installmentAllowed, status });
    if (salePrice !== p.salePrice) t.set(col("priceHistory").doc(), { productId, oldPrice: p.salePrice, newPrice: salePrice, userId: user.id, createdAt: ts() });
    auditTx(t, user.id, "product.price", "product", productId,
      { salePrice: Sn(p.salePrice), oldPrice: Sn(p.oldPrice), isPublished: p.isPublished },
      { salePrice: Sn(salePrice), oldPrice: Sn(oldPrice), isPublished });
    return { id: productId, salePrice: Sn(salePrice), status };
  });
}
const Sn = (v: number | null) => (v == null ? null : S(v));
