import { z } from "zod";
import { docRef } from "@/server/fs";
import { handle } from "@/server/http";
import { getUser, requireSignedIn } from "@/server/auth";

const view = (d: Record<string, unknown> | undefined) => ({
  name: (d?.name as string) ?? "", email: (d?.email as string | null) ?? null, phone: (d?.phone as string | null) ?? null, address: (d?.address as string | null) ?? null,
});

export const GET = handle(async () => {
  const u = await getUser();
  if (!u) return { customer: null };
  return { customer: { ...view((await docRef("users", u.id).get()).data()), role: u.role } };
});

const patch = z.object({
  name: z.string().trim().min(1, "Укажите имя").max(80),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
});

/** Профиль меняет сам пользователь; роль через этот маршрут не меняется. */
export const PATCH = handle(async (req: Request) => {
  const u = await requireSignedIn();
  const b = patch.parse(await req.json());
  const ref = docRef("users", u.id);
  await ref.set({ name: b.name, ...(b.phone !== undefined ? { phone: b.phone || null } : {}), ...(b.address !== undefined ? { address: b.address || null } : {}) }, { merge: true });
  return { customer: view((await ref.get()).data()) };
});
