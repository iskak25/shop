/**
 * Первый владелец: выдаёт роль owner пользователю по email (custom claims Firebase Auth).
 * Запуск: npx tsx scripts/set-owner.ts [email]   (по умолчанию iskak2512@gmail.com)
 * Аккаунт создаётся заранее, если его ещё нет; потом достаточно войти через Google с этим email.
 * Нужны FIREBASE_SERVICE_ACCOUNT (боевой проект) или переменные эмулятора.
 */
import { loadEnv } from "./env";
loadEnv();

async function main() {
  const { adminAuth } = await import("../src/server/firebase");
  const { docRef, ts } = await import("../src/server/fs");
  const email = (process.argv[2] ?? "iskak2512@gmail.com").trim().toLowerCase();
  const a = adminAuth();
  const user = (await a.getUserByEmail(email).catch(() => null)) ?? (await a.createUser({ email, emailVerified: true }));
  await a.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), role: "owner" });
  await a.revokeRefreshTokens(user.uid);
  await docRef("users", user.uid).set({ email, name: user.displayName ?? "Владелец", role: "owner", isActive: true, createdAt: ts() }, { merge: true });
  console.log(`Готово: ${email} (uid ${user.uid}) теперь владелец. Нужно выйти и войти заново.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
