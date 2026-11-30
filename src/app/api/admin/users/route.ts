import { z } from "zod";
import { adminAuth } from "@/server/firebase";
import { col } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser, STAFF } from "@/server/auth";
import { createStaff } from "@/server/staff";

/** Сотрудники: пользователи с ролью сотрудника (покупатели в этот список не попадают). */
export const GET = handle(async () => {
  await requireUser("owner");
  const snap = await col("users").get();
  const staff = snap.docs.filter((d) => STAFF.includes(d.data().role));
  const disabled = new Map<string, boolean>();
  if (staff.length) {
    const res = await adminAuth().getUsers(staff.map((d) => ({ uid: d.id })));
    res.users.forEach((u) => disabled.set(u.uid, u.disabled));
  }
  return {
    users: staff.map((d) => {
      const u = d.data();
      return { id: d.id, name: u.name || u.email, email: u.email, phone: u.phone ?? null, role: u.role, isActive: !disabled.get(d.id) };
    }),
  };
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
