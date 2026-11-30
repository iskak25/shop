import { NextResponse } from "next/server";
import { invalidateCatalog } from "@/server/catalog";

/** Ручной сброс кэша витрины: POST с заголовком x-revalidate-secret = REVALIDATE_SECRET. */
export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || req.headers.get("x-revalidate-secret") !== secret) return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  invalidateCatalog();
  return NextResponse.json({ ok: true });
}
