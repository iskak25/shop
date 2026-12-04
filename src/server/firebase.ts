import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

/** Эмулятор Firebase: заданы FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST / FIREBASE_STORAGE_EMULATOR_HOST. */
export const usesEmulator = () => !!process.env.FIRESTORE_EMULATOR_HOST;

export const projectId = () => process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-dada-dom";
export const bucketName = () => process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${projectId()}.appspot.com`;

/** Ключ сервисного аккаунта (JSON в base64) лежит только в переменной окружения FIREBASE_SERVICE_ACCOUNT. */
function app(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!sa && !usesEmulator()) throw new Error("Не задан FIREBASE_SERVICE_ACCOUNT (JSON сервисного аккаунта в base64)");
  return initializeApp({
    projectId: projectId(),
    storageBucket: bucketName(),
    ...(sa && !usesEmulator() ? { credential: cert(JSON.parse(Buffer.from(sa, "base64").toString("utf8"))) } : {}),
  });
}

let configured = false;
export function db(): Firestore {
  const f = getFirestore(app());
  if (!configured) {
    // в dev модуль перезагружается, а экземпляр Firestore остаётся: повторный settings() бросает ошибку
    try { f.settings({ ignoreUndefinedProperties: true }); } catch { /* уже настроен */ }
    configured = true;
  }
  return f;
}
export const adminAuth = () => getAuth(app());
export const bucket = () => getStorage(app()).bucket(bucketName());
