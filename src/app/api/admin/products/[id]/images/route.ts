import { z } from "zod";
import { db } from "@/server/firebase";
import { allocIds, docRef, type ProductDoc } from "@/server/fs";
import { bad, handle, notFound } from "@/server/http";
import { requireUser } from "@/server/auth";
import { deleteImage, saveImage } from "@/server/files";
import { auditTx } from "@/server/support";

const MAX_PER_PRODUCT = 10;
type Ctx = { params: Promise<{ id: string }> };

const view = (i: { id: number; path: string }, sort: number) => ({ id: i.id, src: `/api/files/${i.path}.webp`, thumb: `/api/files/${i.path}-sm.webp`, sort });

export const GET = handle(async (_: Request, { params }: Ctx) => {
  await requireUser("owner", "manager");
  const p = (await docRef("products", Number((await params).id)).get()).data() as ProductDoc | undefined;
  return { images: (p?.images ?? []).map(view) };
});

/** Загрузка одного или нескольких файлов (multipart, поле «files»). Фото сохраняются в Firebase Storage. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const u = await requireUser("owner", "manager");
  const productId = Number((await params).id);
  const cur = (await docRef("products", productId).get()).data() as ProductDoc | undefined;
  if (!cur) throw notFound();
  const files = (await req.formData()).getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) throw bad("Выберите файлы");
  if ((cur.images?.length ?? 0) + files.length > MAX_PER_PRODUCT) throw bad(`Не более ${MAX_PER_PRODUCT} фото на товар`);

  const saved: string[] = [];
  try {
    for (const f of files) saved.push(await saveImage(f));
  } catch (e) {
    await Promise.all(saved.map(deleteImage)); // не оставляем часть загрузки
    throw e;
  }
  const ids = await allocIds("images", saved.length);
  await db().runTransaction(async (t) => {
    const p = (await t.get(docRef("products", productId))).data() as ProductDoc;
    t.update(docRef("products", productId), { images: [...(p.images ?? []), ...saved.map((path, i) => ({ id: ids[i], path }))] });
    auditTx(t, u.id, "product.images.add", "product", productId, null, { count: saved.length });
  });
  return { added: saved.length };
});

const patch = z.object({ imageId: z.number().int(), makeMain: z.literal(true) });

/** Сделать фото главным (первым). */
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const u = await requireUser("owner", "manager");
  const productId = Number((await params).id);
  const b = patch.parse(await req.json());
  await db().runTransaction(async (t) => {
    const p = (await t.get(docRef("products", productId))).data() as ProductDoc | undefined;
    const img = p?.images?.find((i) => i.id === b.imageId);
    if (!p || !img) throw notFound();
    t.update(docRef("products", productId), { images: [img, ...p.images.filter((i) => i.id !== b.imageId)] });
    auditTx(t, u.id, "product.images.main", "product", productId, null, { imageId: b.imageId });
  });
  return { ok: true };
});

export const DELETE = handle(async (req: Request, { params }: Ctx) => {
  const u = await requireUser("owner", "manager");
  const productId = Number((await params).id);
  const imageId = Number(new URL(req.url).searchParams.get("imageId"));
  const path = await db().runTransaction(async (t) => {
    const p = (await t.get(docRef("products", productId))).data() as ProductDoc | undefined;
    const img = p?.images?.find((i) => i.id === imageId);
    if (!p || !img) throw notFound();
    t.update(docRef("products", productId), { images: p.images.filter((i) => i.id !== imageId) });
    auditTx(t, u.id, "product.images.delete", "product", productId, { imageId }, null);
    return img.path;
  });
  await deleteImage(path);
  return { ok: true };
});
