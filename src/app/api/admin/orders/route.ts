import { z } from "zod";
import { col, dateOf, S } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { STATUS_RU, createOrder, expireReservations, setOrderStatus, type OrderDoc } from "@/server/orders";

export const GET = handle(async (req: Request) => {
  const u = await requireUser("owner", "manager", "cashier");
  await expireReservations();
  const status = new URL(req.url).searchParams.get("status");
  const q = status ? col("orders").where("status", "==", status) : col("orders");
  const snap = await q.orderBy("createdAt", "desc").limit(200).get();
  const rows = snap.docs.map((d) => d.data() as OrderDoc)
    // продавец видит свои продажи в магазине и все заказы с сайта и из мессенджеров
    .filter((o) => u.role !== "cashier" || o.sellerId === u.id || o.source !== "store")
    .slice(0, 100);
  return {
    orders: rows.map((o) => ({
      id: o.id, number: o.number, source: o.source, status: o.status, statusLabel: STATUS_RU[o.status], paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
      deliveryType: o.deliveryType, address: o.address, total: S(o.total), discount: S(o.discount), reserveUntil: dateOf(o.reserveUntil), createdAt: dateOf(o.createdAt),
      customer: o.customer ? { name: o.customer.name, phone: o.customer.phone } : null,
      items: o.items.map((i) => ({ name: i.name, qty: i.qty, price: S(i.price), discount: S(i.discount), meta: i.meta })),
    })),
  };
});

const schema = z.object({
  source: z.enum(["instagram", "whatsapp", "store"]),
  customer: z.object({ name: z.string().trim().min(1), phone: z.string().trim().min(5), address: z.string().optional() }).optional(),
  deliveryType: z.enum(["delivery", "pickup"]).default("pickup"),
  address: z.string().optional(),
  paymentMethod: z.enum(["cash", "qr", "installment"]).default("cash"),
  items: z.array(z.object({ productId: z.number().int(), qty: z.number().int().min(1), discount: z.number().min(0).default(0) })).min(1, "Добавьте товары"),
  completeNow: z.boolean().default(false), // касса: продажа сразу выдаётся
});

export const POST = handle(async (req: Request) => {
  const u = await requireUser("owner", "manager", "cashier");
  const { completeNow, ...b } = schema.parse(await req.json());
  const order = await createOrder(b, u);
  if (completeNow) await setOrderStatus(order.id, "delivered", u);
  return order;
});
