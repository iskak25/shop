import { col, dateOf, S } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { stockList } from "@/server/reports";

export const GET = handle(async (req: Request) => {
  const u = await requireUser();
  const pid = Number(new URL(req.url).searchParams.get("movements"));
  if (pid) {
    const snap = await col("movements").where("productId", "==", pid).orderBy("createdAt", "desc").limit(100).get();
    return {
      movements: snap.docs.map((d) => {
        const m = d.data();
        return { id: d.id, type: m.type, qty: m.qty, note: m.note, createdAt: dateOf(m.createdAt), ...(u.role === "owner" ? { unitCost: S(m.unitCost) } : {}) };
      }),
    };
  }
  return { stock: await stockList(u) };
});
