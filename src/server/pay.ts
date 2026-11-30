import { randomUUID } from "node:crypto";
import { docRef, T, ts } from "./fs";
import { HttpError } from "./http";
import { createFinikPayment, finikEnvConfig, finikReady } from "./finik";

/** Публичный адрес сайта: NEXT_PUBLIC_SITE_URL, иначе адрес текущего запроса. Сюда Finik вернёт покупателя и пришлёт вебхук. */
export function siteOrigin(req: Request) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  try {
    return new URL(configured || req.url).origin;
  } catch {
    return new URL(req.url).origin;
  }
}

/** Создаёт платёж Finik под заказ и возвращает ссылку на оплату. */
export async function startFinikPayment(order: { id: number; number: string; total: number }, origin: string) {
  const cfg = finikEnvConfig();
  if (!finikReady(cfg)) throw new HttpError(503, "Онлайн-оплата временно недоступна");
  const paymentId = randomUUID();
  await docRef("payments", paymentId).set({ orderId: order.id, provider: "finik", externalId: paymentId, amount: T(order.total), status: "pending", createdAt: ts() });
  try {
    const created = await createFinikPayment({
      paymentId,
      orderNumber: order.number,
      amount: order.total,
      config: cfg,
      redirectUrl: `${origin}/pay/return?pid=${paymentId}`,
      webhookUrl: `${origin}/api/pay/webhook`,
    });
    if (!created.paymentUrl) throw new Error("no paymentUrl");
    return created.paymentUrl;
  } catch (e) {
    console.error("finik create payment", e);
    await docRef("payments", paymentId).update({ status: "failed" });
    throw new HttpError(502, "Не удалось открыть оплату. Заказ создан, мы свяжемся с вами");
  }
}
