import { adminAuth } from "./firebase";
import { docRef, ts } from "./fs";
import { HttpError, notFound } from "./http";
import { audit } from "./support";
import { STAFF, clearSessionCache, type Role, type SessionUser } from "./auth";

/**
 * Назначение роли: custom claims в Firebase Auth + дубль в users/{uid} для отображения.
 * Сессии пользователя отзываются, поэтому новая роль действует после повторного входа.
 */
export async function setRole(actor: SessionUser, uid: string, role: Role) {
  if (uid === actor.id && role !== "owner") throw new HttpError(409, "Нельзя лишить прав самого себя");
  const a = adminAuth();
  const user = await a.getUser(uid).catch(() => { throw notFound("Пользователь не найден"); });
  const before = (user.customClaims?.role as string) ?? "customer";
  await a.setCustomUserClaims(uid, { ...(user.customClaims ?? {}), role });
  await a.revokeRefreshTokens(uid);
  clearSessionCache();
  await docRef("users", uid).set({ role, email: user.email ?? null, name: user.displayName ?? "" }, { merge: true });
  await audit(actor.id, "user.role", "user", uid, { role: before }, { role });
}

/** Блокировка и возврат доступа: disabled в Firebase Auth + отзыв сессий (уволенный сотрудник сразу теряет доступ). */
export async function setActive(actor: SessionUser, uid: string, active: boolean) {
  if (uid === actor.id && !active) throw new HttpError(409, "Нельзя заблокировать самого себя");
  const a = adminAuth();
  await a.getUser(uid).catch(() => { throw notFound("Пользователь не найден"); });
  await a.updateUser(uid, { disabled: !active });
  if (!active) await a.revokeRefreshTokens(uid);
  clearSessionCache();
  await docRef("users", uid).set({ isActive: active }, { merge: true });
  await audit(actor.id, active ? "user.enable" : "user.disable", "user", uid, null, { isActive: active });
}

/** Новый сотрудник по email: аккаунт создаётся заранее, человек входит через Google с этим же адресом. */
export async function createStaff(actor: SessionUser, p: { name: string; email: string; phone?: string; role: Role }) {
  if (!STAFF.includes(p.role)) throw new HttpError(400, "Неверная роль");
  const a = adminAuth();
  const email = p.email.trim().toLowerCase();
  const user = await a.getUserByEmail(email).catch(() => null) ?? (await a.createUser({ email, displayName: p.name, emailVerified: true }));
  await a.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), role: p.role });
  await a.revokeRefreshTokens(user.uid);
  await docRef("users", user.uid).set({ name: p.name, email, phone: p.phone ?? null, role: p.role, isActive: true, createdAt: ts() }, { merge: true });
  await audit(actor.id, "user.create", "user", user.uid, null, { email, role: p.role });
  return { id: user.uid };
}
