"use client";

/**
 * Firebase Auth в браузере. SDK грузится динамически: только на странице входа и после него,
 * поэтому покупатель, который смотрит каталог, его не скачивает.
 */
const useEmulator = process.env.NEXT_PUBLIC_USE_EMULATOR === "1";
const projectId =process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-dada-dom";
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "demo-key",
  // signInWithPopup требует authDomain даже в эмуляторе, поэтому для эмулятора берём домен по умолчанию
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || (useEmulator ? `${projectId}.firebaseapp.com` : ""),
  projectId,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** Настоящий Firebase-проект подключён (или включён эмулятор). Без этого вход не запускаем. */
export function isFirebaseConfigured() {
  return useEmulator || Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY && config.authDomain && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && config.appId);
}

let ready: Promise<{ auth: import("firebase/auth").Auth; mod: typeof import("firebase/auth") }> | null = null;

async function firebase() {
  ready ??= (async () => {
    const [{ getApps, initializeApp }, mod] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const auth = mod.getAuth(getApps()[0] ?? initializeApp(config));
    if (process.env.NEXT_PUBLIC_USE_EMULATOR === "1") {
      mod.connectAuthEmulator(auth, `http://${process.env.NEXT_PUBLIC_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"}`, { disableWarnings: true });
      auth.settings.appVerificationDisabledForTesting = true; // в эмуляторе SMS-код виден в консоли эмулятора, капча не нужна
    }
    return { auth, mod };
  })();
  return ready;
}

/** Вход через Google (окно выбора аккаунта). Возвращает ID-токен для обмена на серверную сессию. */
export async function signInWithGoogle(): Promise<string> {
  if (!isFirebaseConfigured()) throw new Error("config");
  const { auth, mod } = await firebase();
  const provider = new mod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" }); // всегда показываем выбор аккаунта
  const cred = await mod.signInWithPopup(auth, provider);
  return cred.user.getIdToken(true);
}

/** Вход по SMS: отправляет код и возвращает функцию подтверждения кода (она отдаёт ID-токен). */
export async function startPhoneSignIn(phone: string, containerId: string): Promise<(code: string) => Promise<string>> {
  const { auth, mod } = await firebase();
  const verifier = new mod.RecaptchaVerifier(auth, containerId, { size: "invisible" });
  try {
    const confirmation = await mod.signInWithPhoneNumber(auth, phone, verifier);
    return async (code) => (await confirmation.confirm(code)).user.getIdToken(true);
  } catch (e) {
    verifier.clear();
    throw e;
  }
}

export async function signOutClient() {
  if (!ready) return;
  const { auth, mod } = await ready;
  await mod.signOut(auth).catch(() => {});
}

/** Понятные русские сообщения вместо кодов ошибок Firebase. */
export function authMessage(e: unknown): string {
  if ((e as Error)?.message === "config") return "Вход через Google не настроен: добавьте ключи Firebase в .env.local";
  const code = (e as { code?: string })?.code ?? "";
  if (code.includes("popup-closed") || code.includes("cancelled-popup")) return "Окно входа закрыто";
  if (code.includes("popup-blocked")) return "Браузер заблокировал окно входа: разрешите всплывающие окна";
  if (code.includes("invalid-phone")) return "Неверный номер. Формат: +996700123456";
  if (code.includes("invalid-verification-code") || code.includes("code-expired")) return "Неверный или просроченный код";
  if (code.includes("too-many-requests")) return "Слишком много попыток. Попробуйте позже";
  if (code.includes("user-disabled")) return "Доступ для этого аккаунта закрыт";
  if (code.includes("unauthorized-domain")) return "Этот домен не добавлен в авторизованные домены Firebase";
  if (code.includes("auth-domain-config")) return "Вход не настроен: не задан домен Firebase (NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN)";
  if (code.includes("network"))return "Нет связи. Проверьте интернет";
  return (e as Error)?.message || "Не удалось войти";
}
