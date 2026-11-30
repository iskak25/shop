import { cookies } from "next/headers";
import { adminAuth } from "./firebase";
import { docRef, ts } from "./fs";
import { HttpError } from "./http";

export type Role = "owner" | "manager" | "storekeeper" | "cashier" | "customer";
export const STAFF: Role[] = ["owner", "manager", "storekeeper", "cashier"];
export const ROLE_RU: Record<Role, string> = { owner: "Владелец", manager: "Менеджер", storekeeper: "Кладовщик", cashier: "Продавец", customer: "Покупатель" };
export interface SessionUser { id: string; name: string; email: string; role: Role }

const COOKIE = "dd_session";
const MAX_AGE_MS = 5 * 24 * 3600_000;

/** Роль берётся из custom claims токена Firebase; новый пользователь всегда customer. */
const roleOf = (claims: Record<string, unknown>): Role => (STAFF.includes(claims.role as Role) ? (claims.role as Role) : "customer");

/** Обменивает ID-токен Firebase (после входа через Google или телефон) на серверную сессию в httpOnly-куке. */
export async function createSession(idToken: string) {
  const a = adminAuth();
  const decoded = await a.verifyIdToken(idToken, true).catch(() => { throw new HttpError(401, "Вход не подтверждён. Попробуйте ещё раз"); });
  const ref = docRef("users", decoded.uid);
  const snap = await ref.get();
  const phone = decoded.phone_number ?? null, email = decoded.email ?? null;
  if (!snap.exists) await ref.set({ name: decoded.name ?? "", email, phone, role: roleOf(decoded), createdAt: ts() });
  else await ref.set({ ...(email ? { email } : {}), ...(phone ? { phone } : {}), role: roleOf(decoded) }, { merge: true });
  const cookie = await a.createSessionCookie(idToken, { expiresIn: MAX_AGE_MS });
  (await cookies()).set(COOKIE, cookie, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE_MS / 1000 });
  return { role: roleOf(decoded) };
}

export async function logout() {
  const c = await cookies();
  const v = c.get(COOKIE)?.value;
  c.delete(COOKIE);
  if (v) {
    // выход гасит сессию и на сервере: старая кука больше не пройдёт проверку
    const d = await adminAuth().verifySessionCookie(v).catch(() => null);
    if (d) await adminAuth().revokeRefreshTokens(d.uid).catch(() => {});
  }
}

/** Текущий пользователь (сотрудник или покупатель) или null. Отозванные и заблокированные сессии не проходят. */
export async function getUser(): Promise<SessionUser | null> {
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return null;
  try {
    const d = await adminAuth().verifySessionCookie(v, true);
    return { id: d.uid, name: (d.name as string) ?? "", email: d.email ?? "", role: roleOf(d) };
  } catch {
    return null;
  }
}

/** Только сотрудники; roles сужает круг (без аргументов — любая роль сотрудника). Покупатель сюда не проходит. */
export async function requireUser(...roles: Role[]) {
  const u = await getUser();
  if (!u) throw new HttpError(401, "Требуется вход");
  if (!STAFF.includes(u.role) || (roles.length && !roles.includes(u.role))) throw new HttpError(403, "Недостаточно прав");
  return u;
}

/** Любой вошедший пользователь (покупатель или сотрудник). */
export async function requireSignedIn() {
  const u = await getUser();
  if (!u) throw new HttpError(401, "Требуется вход");
  return u;
}
