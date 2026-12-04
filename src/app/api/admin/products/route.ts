import { z } from "zod";
import { col, S } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { createProduct, listProducts } from "@/server/products";

export const GET = handle(async () => {
  const u = await requireUser();
  const owner = u.role === "owner";
  const [rows, cats] = await Promise.all([listProducts(owner), col("categories").get()]);
  const catName = new Map(cats.docs.map((c) => [c.data().id as number, c.data().nameRu as string]));
  return {
    products: rows.filter((r) => r.p.status !== "archived").map(({ p, qty, reserved, cost }) => ({
      id: p.id, sku: p.sku, barcode: p.barcode, name: p.nameRu, description: p.description, category: catName.get(p.categoryId) ?? "—", categoryId: p.categoryId, brand: p.brand,
      unit: p.unit, salePrice: p.salePrice == null ? null : S(p.salePrice), oldPrice: p.oldPrice == null ? null : S(p.oldPrice), stock: qty, reserved, available: qty - reserved,
      thumb: p.images?.[0] ? `/api/files/${p.images[0].path}-sm.webp` : null, photos: p.images?.length ?? 0,
      minQty: p.minQty, isPublished: p.isPublished, installmentAllowed: p.installmentAllowed, status: p.status,
      ...(owner ? { costPrice: S(cost) } : {}),
    })),
  };
});

const attrs = z.object({
  kind: z.enum(["pot", "pan", "kettle", "kazan", "bowl", "cup"]).default("pot"),
  colors: z.array(z.object({ name: z.string(), hex: z.string() })).default([]),
  sizes: z.array(z.string()).default([]),
  specs: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
});
const schema = z.object({
  nameRu: z.string().trim().min(2, "Укажите название"),
  nameKy: z.string().optional(),
  sku: z.string().trim().optional(),
  barcode: z.string().trim().optional(),
  categoryId: z.number().int(),
  brand: z.string().trim().optional(),
  description: z.string().default(""),
  unit: z.string().default("шт."),
  minQty: z.number().int().min(0).default(0),
  attributes: attrs.default({ kind: "pot", colors: [], sizes: [], specs: [] }),
});

/** Новая карточка товара (владелец, менеджер, кладовщик). */
export const POST = handle(async (req: Request) => {
  const u = await requireUser("owner", "manager", "storekeeper");
  return { id: (await createProduct(u.id, schema.parse(await req.json()))).id };
});
