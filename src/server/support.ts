import { col, docRef, ts, type Tx } from "./fs";

/** Журнал: кто, что, когда, старое и новое значение. Внутри транзакции пишется вместе с изменением. */
export function auditTx(t: Tx, userId: string | null, action: string, entity: string, entityId: number | string | null, before?: unknown, after?: unknown) {
  t.set(col("auditLog").doc(), { userId, action, entity, entityId, before: clean(before), after: clean(after), createdAt: ts() });
}
export function audit(userId: string | null, action: string, entity: string, entityId: number | string | null, before?: unknown, after?: unknown) {
  return col("auditLog").add({ userId, action, entity, entityId, before: clean(before), after: clean(after), createdAt: ts() });
}
/** Firestore не принимает undefined и экзотические объекты: приводим к простому JSON. */
const clean = (v: unknown) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

/** Уведомление владельцу/продавцам в Telegram; без токена пишет в консоль. */
export function notify(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) { console.log(`[notify] ${text}`); return; }
  fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text }),
  }).catch((e) => console.error("telegram", e));
}

const defaults: Record<string, string> = {
  installment_enabled: "1",
  installment_min_amount: "3000",
  installment_reserve_hours: "24",
  installment_terms: "Рассрочка через MBank / М-Бизнес. Менеджер свяжется с вами для оформления.",
  seller_discount_limit_pct: "10",
};
/** Настройки магазина: один документ settings/shop (читать может любой, писать только владелец через API). */
export async function allSettings(): Promise<Record<string, string>> {
  const s = await docRef("settings", "shop").get();
  return { ...defaults, ...((s.data() as Record<string, string> | undefined) ?? {}) };
}
export async function getSetting(key: string) {
  return (await allSettings())[key] ?? "";
}
export const saveSettings = (values: Record<string, string>) => docRef("settings", "shop").set(values, { merge: true });
