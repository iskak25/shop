import { NextRequest, NextResponse } from "next/server";
import { finikWebhookPaymentId, verifyFinikCallback, type FinikWebhook } from "@/server/finik";
import { invalidateCatalog } from "@/server/catalog";
import { markOrderPaid, markPaymentFailed } from "@/server/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUCCEEDED = new Set(["SUCCEEDED", "SUCCESS", "PAID"]);

export async function POST(req: NextRequest) {
  try {
    const raw = await req.text();
    let body: FinikWebhook = {};
    try {
      body = JSON.parse(raw) as FinikWebhook;
    } catch {
      return NextResponse.json({ error: "body" }, { status: 400 });
    }
    const signature = req.headers.get("signature") || "";
    const timestamp = req.headers.get("x-api-timestamp") || "";
    const forwarded = req.headers.get("x-forwarded-host") || "";
    const host = req.headers.get("host") || "";
    let siteHost = "";
    try {
      siteHost = process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).host : "";
    } catch {
      siteHost = "";
    }
    const ok = await verifyFinikCallback({
      method: "POST",
      path: "/api/pay/webhook",
      hosts: [forwarded, host, siteHost],
      timestamp,
      signature,
      body,
      extraHeaders: Object.fromEntries([...req.headers.entries()].filter(([name]) => name.startsWith("x-api-"))),
      query: Object.fromEntries(req.nextUrl.searchParams),
      preferBeta: process.env.FINIK_BETA === "1" || process.env.FINIK_BETA === "true",
    });
    if (!ok) {
      console.info("[FINIK_WEBHOOK_VERIFY_FAIL]", { hasSignature: Boolean(signature), hasTimestamp: Boolean(timestamp), forwarded, host, siteHost, bodyKeys: Object.keys(body || {}) });
      return NextResponse.json({ error: "signature" }, { status: 401 });
    }
    const paymentId = finikWebhookPaymentId(body);
    const status = String(body.status || "").toUpperCase();
    if (!paymentId) return NextResponse.json({ error: "payment" }, { status: 400 });
    if (status === "FAILED" || status === "CANCELLED" || status === "CANCELED") {
      const done = await markPaymentFailed(paymentId, status === "FAILED" ? "failed" : "cancelled");
      invalidateCatalog();
      console.info("[FINIK_WEBHOOK]", { paymentId, status, failed: done });
      return NextResponse.json({ ok: true });
    }
    if (!SUCCEEDED.has(status)) return NextResponse.json({ ok: true });
    const done = await markOrderPaid(paymentId, Number(body.amount ?? body.fields?.amount ?? 0), body);
    console.info("[FINIK_WEBHOOK]", { paymentId, status, fulfilled: done });
    if (!done) return NextResponse.json({ error: "payment" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("finik webhook", err);
    return NextResponse.json({ error: err instanceof Error ? err.message.slice(0, 300) : "webhook" }, { status: 500 });
  }
}
