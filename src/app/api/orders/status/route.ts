import { col, S } from "@/server/fs";
import { handle, notFound } from "@/server/http";
import { STATUS_RU, type OrderDoc } from "@/server/orders";

const digits = (s: string) => s.replace(/\D/g, "");

/** Статус заказа по номеру и телефону. */
export const GET = handle(async (req: Request) => {
  const u = new URL(req.url);
  const number = digits(u.searchParams.get("number") ?? "");
  const phone = digits(u.searchParams.get("phone") ?? "");
  const snap = number ? await col("orders").where("number", "==", number).limit(1).get() : null;
  const o = snap?.docs[0]?.data() as OrderDoc | undefined;
  if (!o || phone.length < 9 || !o.customer?.phone || digits(o.customer.phone).slice(-9) !== phone.slice(-9)) throw notFound("Заказ не найден. Проверьте номер и телефон");
  return {
    number: o.number, status: o.status, statusLabel: STATUS_RU[o.status], total: S(o.total), createdAt: o.createdAt.toDate(),
    items: o.items.map((i) => ({ name: i.name, qty: i.qty, price: S(i.price) })),
  };
});
