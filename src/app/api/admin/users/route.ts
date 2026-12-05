import { z } from "zod";
import { adminAuth } from "@/server/firebase";
import { col } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser, STAFF } from "@/server/auth";
import { createStaff } from "@/server/staff";

/** Все зарегистрированные: сначала сотрудники, затем покупатели. Роль можно выдать прямо из списка. */
export const GET = handle(async () => {
  await requireUser("owner");
  const snap = await col("users").get();
  const all = snap.docs.filter((d) => d.data().email || d.data().phone);
  const disabled = new Map<string, boolean>();
  for (let i = 0; i < all.length; i += 100) {
    const res = await adminAuth().getUsers(all.slice(i, i + 100).map((d) => ({ uid: d.id })));
    res.users.forEach((u) => disabled.set(u.uid, u.disabled));
  }
  const rows = all.map((d) => {
    const u = d.data();
    return { id: d.id, name: u.name || u.email || u.phone, email: u.email ?? u.phone ?? "", phone: u.phone ?? null, role: STAFF.includes(u.role) ? u.role : "customer", isActive: !disabled.get(d.id) };
  });
  return { users: rows.sort((a, b) => Number(a.role === "customer") - Number(b.role === "customer")) };
});

const schema = z.object({
  name: z.string().trim().min(2, "Укажите имя"),
  email: z.string().email("Неверный email"),
  phone: z.string().optional(),
  role: z.enum(["owner", "manager", "storekeeper", "cashier"]),
});

export const POST = handle(async (req: Request) => {
  const me = await requireUser("owner");
  return createStaff(me, schema.parse(await req.json()));
});
