import { z } from "zod";
import { col, dateOf, S } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { createReceipt } from "@/server/stock";

type RItem = { productId: number; qty: number; purchasePrice: number; landedCost: number };

export const GET = handle(async () => {
  const u = await requireUser("owner", "storekeeper");
  const snap = await col("receipts").orderBy("date", "desc").limit(200).get();
  const rows = snap.docs.map((d) => d.data()).filter((r) => u.role === "owner" || r.createdBy === u.id).slice(0, 100);
  const names = new Map((await col("products").select("nameRu").get()).docs.map((d) => [Number(d.id), d.data().nameRu as string]));
  return {
    receipts: rows.map((r) => ({
      id: r.id, number: r.number, date: dateOf(r.date), status: r.status, supplier: r.supplierName ?? null, invoiceNo: r.invoiceNo, extraCosts: S(r.extraCosts),
      total: Math.round(S((r.items as RItem[]).reduce((n, i) => n + i.qty * i.purchasePrice, 0) + r.extraCosts)),
      items: (r.items as RItem[]).map((i) => ({ name: names.get(i.productId) ?? "—", qty: i.qty, purchasePrice: S(i.purchasePrice), landedCost: S(i.landedCost) })),
    })),
  };
});

const schema = z.object({
  supplier: z.string().optional(),
  invoiceNo: z.string().optional(),
  extraCosts: z.number().min(0).default(0),
  items: z.array(z.object({ productId: z.number().int(), qty: z.number().int().min(1), purchasePrice: z.number().min(0) })).min(1, "Добавьте позиции"),
});

export const POST = handle(async (req: Request) => {
  const u = await requireUser("owner", "storekeeper");
  return createReceipt(u, schema.parse(await req.json()));
});
