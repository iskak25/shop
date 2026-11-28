import { db } from "@/server/db";
import { handle, notFound } from "@/server/http";

export const dynamic = "force-dynamic";

/** Статус онлайн-оплаты по id платежа (случайный UUID из ссылки возврата). Единственный источник правды — вебхук Finik. */
export const GET = handle(async (req: Request) => {
  const pid = new URL(req.url).searchParams.get("pid")?.trim() ?? "";
  const pay = pid ? await db.payment.findUnique({ where: { externalId: pid }, include: { order: true } }) : null;
  if (!pay) throw notFound("Платёж не найден");
  return { status: pay.status, orderNumber: pay.order.number, total: pay.amount };
});
