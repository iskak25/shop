/**
 * Импорт каталога из JSON (формат dadadom_catalog.json) в Firestore.
 * Запуск: npx tsx scripts/import.ts <catalog.json> [папка-с-картинками]
 * Каждый вариант (размер/объём) становится отдельным товаром со своей ценой и артикулом.
 * Повторный запуск обновляет уже импортированные товары по артикулу и не дублирует их.
 * Остаток не задаётся: товар появится «в наличии» после проведения прихода.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { loadEnv } from "./env";
loadEnv();

type Variant = { sku: string; diameter_cm?: number; volume_l?: number; option?: string; price: number | null; old_price: number | null; image?: string };
type Item = { slug: string; name: string; category: string; brand: string | null; features?: string[]; contents?: string[]; variants: Variant[]; images?: string[]; source_posts?: string[]; note?: string };
type Catalog = { categories: { slug: string; name: string }[]; products: Item[]; shop: { installment?: unknown } };

const KIND: Record<string, string> = { skovorody: "pan", blinnitsy: "pan", soteyniki: "pan", kastryuli: "pot", nabory: "pot", wok: "kazan" };
const num = (n: number) => String(n).replace(".", ",");

function label(v: Variant) {
  const parts = [v.option, v.diameter_cm ? `${v.diameter_cm} см` : "", v.volume_l ? `${num(v.volume_l)} л` : ""].filter(Boolean);
  return parts.join(" / ");
}

async function main() {
  const { createProduct, ensureCategory } = await import("../src/server/products");
  const { saveImage } = await import("../src/server/files");
  const { allocIds, col, docRef, T } = await import("../src/server/fs");

  const [file, imgDir] = process.argv.slice(2);
  if (!file) throw new Error("Укажите путь к JSON");
  const cat: Catalog = JSON.parse(await readFile(file, "utf8"));
  const dir = imgDir ?? path.dirname(file);
  const files = new Set(await readdir(dir));
  const installment = Boolean(cat.shop.installment);

  const used = new Set(cat.products.map((p) => p.category));
  const catIds: Record<string, number> = {};
  for (const [i, c] of cat.categories.filter((c) => used.has(c.slug)).entries()) catIds[c.slug] = await ensureCategory(c.slug, c.name, 10 + i);

  let created = 0, updated = 0, images = 0, storageDown = false;
  for (const p of cat.products) {
    for (const v of p.variants) {
      const lbl = label(v);
      const single = p.variants.length === 1;
      const priced = v.price != null;
      const nameRu = single || !lbl ? p.name : `${p.name}, ${lbl}`;
      const description = [...(p.features ?? []), ...(p.contents?.length ? [`В наборе: ${p.contents.join(", ")}`] : [])].join(". ");
      const attributes = {
        kind: KIND[p.category] ?? "bowl", colors: [], sizes: lbl ? [lbl] : [],
        specs: [...(p.features ?? []).map((f) => ({ label: "Особенность", value: f })), ...(p.contents ?? []).map((c) => ({ label: "В комплекте", value: c }))],
      };
      const money = {
        salePrice: v.price == null ? null : T(v.price),
        oldPrice: v.old_price && v.price && v.old_price > v.price ? T(v.old_price) : null,
        isPublished: priced, status: priced ? "active" : "awaiting_price", installmentAllowed: priced && installment,
      };

      const found = await col("products").where("sku", "==", v.sku).limit(1).get();
      let id: number;
      let hasImages: boolean;
      if (!found.empty) {
        const d = found.docs[0].data();
        id = d.id; hasImages = (d.images ?? []).length > 0;
        await found.docs[0].ref.update({ nameRu, description, attributes, categoryId: catIds[p.category], brand: p.brand, ...money });
        updated++;
      } else {
        const slug = single ? p.slug : `${p.slug}-${v.sku.toLowerCase()}`;
        id = (await createProduct(null, { nameRu, sku: v.sku, categoryId: catIds[p.category], brand: p.brand ?? undefined, description, unit: "шт.", minQty: 0, attributes }, { slug, ...money } as never)).id;
        hasImages = false; created++;
      }

      // файл по имени из JSON, иначе любой файл, в имени которого есть код поста-источника
      const byPost = [...files].find((f) => /\.(jpe?g|png|webp)$/i.test(f) && p.source_posts?.some((c) => f.includes(c)));
      const pic = [v.image, p.images?.[0]].find((f) => f && files.has(f)) ?? byPost;
      if (pic && !hasImages && !storageDown) {
        try {
          const saved = await saveImage(new File([await readFile(path.join(dir, pic))], pic, { type: "image/jpeg" }));
          const [imageId] = await allocIds("images");
          await docRef("products", id).update({ images: [{ id: imageId, path: saved }] });
          images++;
        } catch (e) {
          // нет бакета Storage (не включён в консоли): товары грузим без фото, фото добавит повторный запуск
          storageDown = true;
          console.warn(`Фото не загружены: ${(e as Error).message}. Включите Storage в консоли Firebase и запустите импорт ещё раз.`);
        }
      }
    }
  }
  console.log(`Готово: создано ${created}, обновлено ${updated}, фото добавлено ${images}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
