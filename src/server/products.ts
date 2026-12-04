import { allocIds, col, docRef, ts, type ProductDoc } from "./fs";
import { conflict } from "./http";
import { db } from "./firebase";
import { auditTx } from "./support";
import { slugify } from "./slug";

export interface ProductRow { p: ProductDoc; qty: number; reserved: number; cost: number }

/** Все товары с остатками (и себестоимостью, если includeCost): три чтения коллекций вместо поштучных запросов. */
export async function listProducts(includeCost: boolean): Promise<ProductRow[]> {
  const [ps, ss, cs] = await Promise.all([col("products").get(), col("stock").get(), includeCost ? col("costs").get() : Promise.resolve(null)]);
  const stock = new Map(ss.docs.map((d) => [d.id, d.data()]));
  const cost = new Map(cs?.docs.map((d) => [d.id, d.data().avgCost as number]) ?? []);
  return ps.docs
    .map((d) => d.data() as ProductDoc)
    .sort((a, b) => a.id - b.id)
    .map((p) => ({ p, qty: stock.get(String(p.id))?.qty ?? 0, reserved: stock.get(String(p.id))?.reserved ?? 0, cost: cost.get(String(p.id)) ?? 0 }));
}

export interface NewProduct {
  nameRu: string; nameKy?: string; sku?: string; barcode?: string; categoryId: number; brand?: string; description: string; unit: string;
  minQty: number; attributes: Record<string, unknown>;
}

/** Новая карточка товара: публичные поля в products, остаток и себестоимость в закрытых stock и costs. init задаёт цену/публикацию (импорт, демо-данные), деньги в тыйынах. */
export async function createProduct(userId: string | null, b: NewProduct, init: Partial<ProductDoc> = {}) {
  const [id] = await allocIds("products");
  let slug = init.slug ?? slugify(b.nameRu);
  if (!(await col("products").where("slug", "==", slug).limit(1).get()).empty) slug = `${slug}-${Date.now().toString(36)}`;
  const sku = b.sku || `DD-${String(id).padStart(4, "0")}`;
  if (!(await col("products").where("sku", "==", sku).limit(1).get()).empty) throw conflict("Артикул уже используется");
  if (b.barcode && !(await col("products").where("barcode", "==", b.barcode).limit(1).get()).empty) throw conflict("Штрихкод уже используется");
  const p: ProductDoc = {
    id, sku, barcode: b.barcode || null, nameRu: b.nameRu, nameKy: b.nameKy, slug, description: b.description, attributes: b.attributes, unit: b.unit,
    categoryId: b.categoryId, brand: b.brand || null, salePrice: null, oldPrice: null, minQty: b.minQty, isPublished: false, installmentAllowed: false,
    status: "draft", images: [], inStock: false, stockLevel: "out", createdAt: ts(), ...init,
  };
  await db().runTransaction(async (t) => {
    t.set(docRef("products", id), p);
    t.set(docRef("stock", id), { qty: 0, reserved: 0, updatedAt: ts() });
    t.set(docRef("costs", id), { avgCost: 0, updatedAt: ts() });
    auditTx(t, userId, "product.create", "product", id, null, { name: b.nameRu, sku });
  });
  return { id, sku };
}

/** Категория по slug: создаёт или обновляет название. */
export async function ensureCategory(slug: string, nameRu: string, sort: number) {
  const found = await col("categories").where("slug", "==", slug).limit(1).get();
  if (!found.empty) {
    await found.docs[0].ref.update({ nameRu });
    return found.docs[0].data().id as number;
  }
  const [id] = await allocIds("categories");
  await docRef("categories", id).set({ id, nameRu, slug, sort, isVisible: true, parentId: null });
  return id;
}
