import { docRef, S } from "@/server/fs";
import { handle, notFound } from "@/server/http";

export const dynamic = "force-dynamic";

/** Статус онлайн-оплаты по id платежа (случайный UUID из ссылки возврата). Единственный источник правды: вебхук Finik. */
export const GET = handle(async (req: Request) => {
  const pid = new URL(req.url).searchParams.get("pid")?.trim() ?? "";
  const pay = pid && pid.length < 100 && !pid.includes("/") ? (await docRef("payments", pid).get()).data() : null;
  if (!pay) throw notFound("Платёж не найден");
  const order = (await docRef("orders", pay.orderId).get()).data();
  return { status: pay.status, orderNumber: order?.number, total: S(pay.amount) };
});
