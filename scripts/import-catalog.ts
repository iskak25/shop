/**
 * Импорт каталога из JSON (формат dadadom_catalog.json) в БД.
 * Запуск: npx tsx scripts/import-catalog.ts <catalog.json> [папка-с-картинками]
 * Каждый вариант (размер/объём) становится отдельным товаром со своей ценой и артикулом.
 * Повторный запуск обновляет уже импортированные товары по артикулу и не дублирует их.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { db } from "../src/server/db";
import { saveImage } from "../src/server/files";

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
  const [file, imgDir] = process.argv.slice(2);
  if (!file) throw new Error("Укажите путь к JSON");
  const cat: Catalog = JSON.parse(await readFile(file, "utf8"));
  const dir = imgDir ?? path.dirname(file);
  const files = new Set(await readdir(dir));
  const installment = Boolean(cat.shop.installment);

  const used = new Set(cat.products.map((p) => p.category));
  const catIds: Record<string, number> = {};
  for (const [i, c] of cat.categories.filter((c) => used.has(c.slug)).entries()) {
    const row = await db.category.upsert({ where: { slug: c.slug }, update: { nameRu: c.name }, create: { slug: c.slug, nameRu: c.name, sort: 10 + i } });
    catIds[c.slug] = row.id;
  }

  let created = 0, updated = 0, images = 0;
  for (const p of cat.products) {
    const brand = p.brand ? await db.brand.upsert({ where: { name: p.brand }, update: {}, create: { name: p.brand } }) : null;
    for (const v of p.variants) {
      const lbl = label(v);
      const single = p.variants.length === 1;
      const priced = v.price != null;
      const data = {
        categoryId: catIds[p.category], brandId: brand?.id ?? null,
        nameRu: single || !lbl ? p.name : `${p.name}, ${lbl}`,
        slug: single ? p.slug : `${p.slug}-${v.sku.toLowerCase()}`,
        description: [...(p.features ?? []), ...(p.contents?.length ? [`В наборе: ${p.contents.join(", ")}`] : [])].join(". "),
        attributes: {
          kind: KIND[p.category] ?? "bowl", colors: [], sizes: lbl ? [lbl] : [],
          specs: [...(p.features ?? []).map((f) => ({ label: "Особенность", value: f })), ...(p.contents ?? []).map((c) => ({ label: "В комплекте", value: c }))],
        },
        salePrice: v.price, oldPrice: v.old_price && v.price && v.old_price > v.price ? v.old_price : null,
        isPublished: priced, status: priced ? "active" : "awaiting_price", installmentAllowed: priced && installment,
      };
      const exists = await db.product.findUnique({ where: { sku: v.sku } });
      const row = exists
        ? await db.product.update({ where: { sku: v.sku }, data })
        : await db.product.create({ data: { ...data, sku: v.sku } });
      exists ? updated++ : created++;

      // файл по имени из JSON, иначе любой файл, в имени которого есть код поста-источника
      const byPost = [...files].find((f) => /\.(jpe?g|png|webp)$/i.test(f) && p.source_posts?.some((c) => f.includes(c)));
      const pic = [v.image, p.images?.[0]].find((f) => f && files.has(f)) ?? byPost;
      if (pic && !(await db.productImage.count({ where: { productId: row.id } }))) {
        const buf = await readFile(path.join(dir, pic));
        const id = await saveImage(new File([buf], pic, { type: "image/jpeg" }));
        await db.productImage.create({ data: { productId: row.id, path: id } });
        images++;
      }
    }
  }
  console.log(`Готово: создано ${created}, обновлено ${updated}, фото добавлено ${images}`);
}

main().finally(() => db.$disconnect());
