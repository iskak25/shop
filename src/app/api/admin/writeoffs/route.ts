import { z } from "zod";
import { col, dateOf, S } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { createWriteOff } from "@/server/stock";

export const GET = handle(async () => {
  const u = await requireUser("owner", "storekeeper");
  const snap = await col("writeoffs").orderBy("date", "desc").limit(200).get();
  const rows = snap.docs.map((d) => d.data()).filter((r) => u.role === "owner" || r.createdBy === u.id).slice(0, 100);
  const [prods, costs] = await Promise.all([col("products").select("nameRu").get(), u.role === "owner" ? col("costs").get() : Promise.resolve(null)]);
  const names = new Map(prods.docs.map((d) => [Number(d.id), d.data().nameRu as string]));
  const cost = new Map(costs?.docs.map((d) => [Number(d.id), d.data().avgCost as number]) ?? []);
  return {
    writeoffs: rows.map((w) => ({
      id: w.id, date: dateOf(w.date), reason: w.reason, status: w.status,
      items: (w.items as { productId: number; qty: number }[]).map((i) => ({ name: names.get(i.productId) ?? "—", qty: i.qty })),
      ...(u.role === "owner" ? { loss: Math.round(S((w.items as { productId: number; qty: number }[]).reduce((n, i) => n + i.qty * (cost.get(i.productId) ?? 0), 0))) } : {}),
    })),
  };
});

const schema = z.object({ reason: z.string().trim().min(2, "Укажите причину"), items: z.array(z.object({ productId: z.number().int(), qty: z.number().int().min(1) })).min(1, "Добавьте позиции") });

export const POST = handle(async (req: Request) => {
  const u = await requireUser("owner", "storekeeper");
  const b = schema.parse(await req.json());
  return createWriteOff(u, b.reason, b.items);
});
