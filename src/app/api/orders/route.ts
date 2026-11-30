import { z } from "zod";
import { HttpError, handle } from "@/server/http";
import { createOrder } from "@/server/orders";
import { getUser } from "@/server/auth";
import { docRef } from "@/server/fs";
import { siteOrigin, startFinikPayment } from "@/server/pay";

const schema = z.object({
  customer: z.object({ name: z.string().trim().min(1, "Укажите имя"), phone: z.string().trim().min(9, "Укажите телефон"), address: z.string().optional() }),
  deliveryType: z.enum(["delivery", "pickup"]),
  address: z.string().optional(),
  paymentMethod: z.enum(["cash", "qr", "installment", "finik"]),
  items: z.array(z.object({ slug: z.string(), qty: z.number().int().min(1).max(50), meta: z.string().optional() })).min(1, "Корзина пуста"),
});

/** Заказ с сайта: можно без входа (имя и телефон), цены берутся на сервере из каталога. */
export const POST = handle(async (req: Request) => {
  const b = schema.parse(await req.json());
  if (b.deliveryType === "delivery" && !b.address?.trim()) throw new HttpError(400, "Укажите адрес доставки");
  const user = await getUser(); // вошедший покупатель: заказ попадёт в его историю
  const order = await createOrder({ ...b, source: "site", uid: user?.id }, null);
  if (user) {
    // подставляем в профиль то, чего там ещё нет, чтобы в следующий раз форма была заполнена
    const ref = docRef("users", user.id);
    const d = (await ref.get()).data() ?? {};
    await ref.set({ ...(d.name ? {} : { name: b.customer.name }), ...(d.phone ? {} : { phone: b.customer.phone }), ...(d.address ? {} : { address: b.customer.address ?? b.address ?? null }) }, { merge: true });
  }
  if (b.paymentMethod !== "finik") return order;
  return { ...order, paymentUrl: await startFinikPayment(order, siteOrigin(req)) };
});
