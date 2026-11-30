import { z } from "zod";
import { db } from "@/server/firebase";
import { docRef, loadStates, saveState } from "@/server/fs";
import { HttpError, handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { setPrice } from "@/server/stock";
import { auditTx } from "@/server/support";

const schema = z.object({
  nameRu: z.string().min(2).optional(),
  description: z.string().optional(),
  categoryId: z.number().int().optional(),
  minQty: z.number().int().min(0).optional(),
  barcode: z.string().nullable().optional(),
  archive: z.boolean().optional(),
  // только владелец:
  salePrice: z.number().min(0.01).nullable().optional(),
  oldPrice: z.number().min(0.01).nullable().optional(),
  isPublished: z.boolean().optional(),
  installmentAllowed: z.boolean().optional(),
});

export const PATCH = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser("owner", "manager");
  const id = Number((await params).id);
  const b = schema.parse(await req.json());
  const { salePrice, oldPrice, isPublished, installmentAllowed, archive, ...info } = b;
  const priceTouched = [salePrice, oldPrice, isPublished, installmentAllowed].some((v) => v !== undefined);
  if (priceTouched && u.role !== "owner") throw new HttpError(403, "Цену и публикацию задаёт только владелец");
  if (Object.keys(info).length || archive !== undefined) {
    await db().runTransaction(async (t) => {
      const [st] = [...(await loadStates(t, [id])).values()];
      const before = { ...st.p };
      st.p = { ...st.p, ...info, ...(archive ? { status: "archived" as const, isPublished: false } : {}) };
      t.update(docRef("products", id), { ...info, ...(archive ? { status: "archived", isPublished: false } : {}) });
      saveState(t, st); // minQty влияет на уровень наличия на витрине
      auditTx(t, u.id, "product.update", "product", id, { name: before.nameRu, minQty: before.minQty, status: before.status }, { ...info, archive });
    });
  }
  if (priceTouched) await setPrice(u, id, { salePrice, oldPrice, isPublished, installmentAllowed });
  return { ok: true };
});
