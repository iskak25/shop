import { revalidateTag, unstable_cache } from "next/cache";
import { col, Sn, type ProductDoc } from "./fs";
import type { Kind, Product } from "@/lib/data";

const TAG = "catalog";

/** Сбрасывает кэш витрины после изменения товаров, цен, остатков и заказов. Вне Next (скрипты, seed) молча ничего не делает. */
export function invalidateCatalog() {
  try { revalidateTag(TAG); } catch { /* нет контекста Next */ }
}

/** Публичный каталог: только опубликованные товары с ценой; точный остаток и закупка не передаются (на карточке лишь уровень наличия). Кэш 5 минут + сброс по тегу при изменениях. */
const cachedProducts = unstable_cache(loadPublicProducts, ["public-products"], { tags: [TAG], revalidate: 300 });
/** Если Firestore недоступен (сборка без ключей, сбой сети), витрина открывается пустой, а не падает; пустой ответ не кэшируется. */
export async function getPublicProducts(): Promise<Product[]> {
  try { return await cachedProducts(); } catch (e) { console.error("catalog:", (e as Error).message); return []; }
}

async function loadPublicProducts(): Promise<Product[]> {
  const [prods, cats] = await Promise.all([col("products").where("isPublished", "==", true).get(), col("categories").get()]);
  const catName = new Map(cats.docs.filter((c) => c.data().isVisible !== false).map((c) => [c.data().id as number, c.data().nameRu as string]));
  return prods.docs
    .map((d) => d.data() as ProductDoc)
    .filter((p) => p.salePrice != null && p.status === "active" && catName.has(p.categoryId))
    .sort((a, b) => a.id - b.id)
    .map((p) => {
      const a = (p.attributes ?? {}) as { kind?: Kind; colors?: { name: string; hex: string }[]; sizes?: string[]; specs?: { label: string; value: string }[] };
      return {
        id: p.id,
        slug: p.slug,
        name: p.nameRu,
        category: catName.get(p.categoryId)!,
        kind: a.kind ?? "pot",
        price: Sn(p.salePrice)!,
        oldPrice: Sn(p.oldPrice) ?? undefined,
        colors: a.colors?.length ? a.colors : [{ name: "Классический", hex: "#c9b8a0" }],
        sizes: a.sizes?.length ? a.sizes : [p.unit],
        description: p.description,
        specs: a.specs ?? [],
        stock: p.stockLevel ?? "out",
        installment: p.installmentAllowed,
        images: (p.images ?? []).map((i) => ({ src: `/api/files/${i.path}.webp`, thumb: `/api/files/${i.path}-sm.webp` })),
      };
    });
}

const cachedCategories = unstable_cache(async () => {
  const rows = await col("categories").get();
  return rows.docs.map((d) => d.data()).filter((c) => c.isVisible !== false).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map((c) => c.nameRu as string);
}, ["public-categories"], { tags: [TAG], revalidate: 300 });
export async function getPublicCategories(): Promise<string[]> {
  try { return await cachedCategories(); } catch { return []; }
}
