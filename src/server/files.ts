import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { bad } from "./http";
import { bucket, bucketName, usesEmulator } from "./firebase";

const MAX_BYTES = 5 * 1024 * 1024; // как в правилах Storage: картинки до 5 МБ
const FORMATS = new Set(["jpeg", "png", "webp", "avif"]);
export const FILE_RE = /^[0-9a-f-]{36}(-sm)?\.webp$/;

/** Прямой адрес файла в Firebase Storage (доступ на чтение открыт правилами storage.rules). */
export function publicUrl(name: string) {
  const obj = encodeURIComponent(`products/${name}`);
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  return usesEmulator() && host ? `http://${host}/v0/b/${bucketName()}/o/${obj}?alt=media` : `https://firebasestorage.googleapis.com/v0/b/${bucketName()}/o/${obj}?alt=media`;
}

/** Сохраняет фото в Storage как WebP: основное (до 1600 px) и миниатюра (480 px). Прозрачность PNG сохраняется. */
export async function saveImage(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw bad(`«${file.name}»: файл больше 5 МБ`);
  const input = Buffer.from(await file.arrayBuffer());
  let format: string | undefined;
  try {
    format = (await sharp(input).metadata()).format;
  } catch {
    throw bad(`«${file.name}»: это не изображение`);
  }
  if (!format || !FORMATS.has(format)) throw bad(`«${file.name}»: допустимы JPG, PNG, WebP, AVIF`);

  const id = randomUUID();
  const base = sharp(input).rotate(); // учитываем поворот из EXIF; метаданные (GPS и т.п.) не копируются
  const [full, thumb] = await Promise.all([
    base.clone().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
    base.clone().resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(),
  ]);
  const meta = { contentType: "image/webp", cacheControl: "public, max-age=31536000, immutable" };
  await Promise.all([
    bucket().file(`products/${id}.webp`).save(full, { metadata: meta, resumable: false }),
    bucket().file(`products/${id}-sm.webp`).save(thumb, { metadata: meta, resumable: false }),
  ]);
  return id;
}

export async function deleteImage(id: string) {
  await Promise.all([`${id}.webp`, `${id}-sm.webp`].map((f) => bucket().file(`products/${f}`).delete({ ignoreNotFound: true }).catch(() => {})));
}
