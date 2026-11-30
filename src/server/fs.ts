import { Timestamp, type DocumentData, type Transaction } from "firebase-admin/firestore";
import { db } from "./firebase";
import { notFound } from "./http";

export type Tx = Transaction;

/** Деньги в Firestore хранятся целыми тыйынами (1 сом = 100), наружу (API, интерфейс) отдаются в сомах. */
export const T = (som: number) => Math.round(som * 100);
export const S = (t: number) => t / 100;
export const Sn = (t: number | null | undefined) => (t == null ? null : t / 100);
export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Firestore Timestamp → Date (для ответов API и сравнения). */
export const dateOf = (v: unknown): Date | null => (v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : null);
export const ts = (d: Date = new Date()) => Timestamp.fromDate(d);

/** Дата дня по времени Бишкека (UTC+6): ключ документа dailyStats. */
export const dayKey = (d: Date = new Date()) => new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 10);

export const col = (name: string) => db().collection(name);
export const docRef = (name: string, id: string | number) => col(name).doc(String(id));

/** Числовые id для документов, на которые ссылается интерфейс (товары, заказы, приходы…). Счётчик в counters/{name}. */
export async function allocIds(name: string, n = 1): Promise<number[]> {
  const r = docRef("counters", name);
  const start = await db().runTransaction(async (t) => {
    const cur = ((await t.get(r)).data()?.n as number | undefined) ?? 0;
    t.set(r, { n: cur + n });
    return cur;
  });
  return Array.from({ length: n }, (_, i) => start + 1 + i);
}

export interface ProductDoc extends DocumentData {
  id: number; sku: string; barcode: string | null; nameRu: string; nameKy?: string; slug: string; description: string;
  attributes: Record<string, unknown>; unit: string; categoryId: number; brand: string | null;
  salePrice: number | null; oldPrice: number | null; minQty: number; isPublished: boolean; installmentAllowed: boolean;
  status: "draft" | "awaiting_price" | "active" | "archived";
  images: { id: number; path: string }[];
  inStock: boolean; stockLevel: "out" | "few" | "many"; createdAt: Timestamp;
}

/** Товар вместе с остатком и себестоимостью (они лежат в отдельных коллекциях stock и costs). */
export interface ProductState { p: ProductDoc; qty: number; reserved: number; cost: number; touched?: boolean }

/** Читает товары, остатки и себестоимость внутри транзакции. Все чтения должны идти до первой записи. */
export async function loadStates(t: Tx, ids: number[]): Promise<Map<number, ProductState>> {
  const uniq = [...new Set(ids)];
  const refs = uniq.flatMap((id) => [docRef("products", id), docRef("stock", id), docRef("costs", id)]);
  const snaps = refs.length ? await t.getAll(...refs) : [];
  const out = new Map<number, ProductState>();
  uniq.forEach((id, i) => {
    const [p, s, c] = [snaps[i * 3], snaps[i * 3 + 1], snaps[i * 3 + 2]];
    if (!p.exists) throw notFound(`Товар #${id} не найден`);
    out.set(id, { p: p.data() as ProductDoc, qty: (s.data()?.qty as number) ?? 0, reserved: (s.data()?.reserved as number) ?? 0, cost: (c.data()?.avgCost as number) ?? 0 });
  });
  return out;
}

/** Уровень наличия для витрины: храним на карточке, чтобы покупатель не читал закрытые коллекции склада. */
export function levelOf(st: ProductState): { inStock: boolean; stockLevel: "out" | "few" | "many" } {
  const available = st.qty - st.reserved;
  return { inStock: available > 0, stockLevel: available <= 0 ? "out" : available <= Math.max(3, st.p.minQty) ? "few" : "many" };
}

/** Записывает остаток, себестоимость и производные поля карточки. */
export function saveState(t: Tx, st: ProductState) {
  const id = st.p.id;
  t.set(docRef("stock", id), { qty: st.qty, reserved: st.reserved, updatedAt: ts() });
  t.set(docRef("costs", id), { avgCost: st.cost, updatedAt: ts() });
  t.update(docRef("products", id), { ...levelOf(st), status: st.p.status, isPublished: st.p.isPublished });
}

/** Свободный остаток: физический минус резерв. */
export const available = (st: ProductState) => st.qty - st.reserved;
