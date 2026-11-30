import { z } from "zod";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { setPrice } from "@/server/stock";
import { listProducts } from "@/server/products";
import { S } from "@/server/fs";

const schema = z.object({ percent: z.number().min(0).max(500), ids: z.array(z.number().int()).optional(), publish: z.boolean().default(true) });

/** «Себестоимость + наценка %» сразу для всех товаров, ждущих цену (или для выбранных). */
export const POST = handle(async (req: Request) => {
  const u = await requireUser("owner");
  const b = schema.parse(await req.json());
  const rows = (await listProducts(true)).filter((r) => (b.ids ? b.ids.includes(r.p.id) : r.p.status === "awaiting_price"));
  for (const r of rows) {
    const price = Math.max(10, Math.round((S(r.cost) * (1 + b.percent / 100)) / 10) * 10);
    await setPrice(u, r.p.id, { salePrice: price, isPublished: b.publish });
  }
  return { updated: rows.length };
});
