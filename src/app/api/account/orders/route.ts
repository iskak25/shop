import { col, dateOf, S } from "@/server/fs";
import { handle } from "@/server/http";
import { requireSignedIn } from "@/server/auth";
import { STATUS_RU, type OrderDoc } from "@/server/orders";

/** История заказов покупателя: только его собственные (uid заказа совпадает с uid сессии). */
export const GET = handle(async () => {
  const u = await requireSignedIn();
  const snap = await col("orders").where("uid", "==", u.id).get();
  const rows = snap.docs.map((d) => d.data() as OrderDoc).sort((a, b) => b.id - a.id);
  return {
    orders: rows.map((o) => ({
      number: o.number, createdAt: dateOf(o.createdAt), status: o.status, statusLabel: STATUS_RU[o.status] ?? o.status, total: S(o.total),
      items: o.items.map((i) => `${i.name} × ${i.qty}`),
    })),
  };
});
