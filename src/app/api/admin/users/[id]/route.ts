import { z } from "zod";
import { docRef } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { setActive, setRole } from "@/server/staff";

const schema = z.object({
  name: z.string().min(2).optional(),
  role: z.enum(["owner", "manager", "storekeeper", "cashier", "customer"]).optional(),
  isActive: z.boolean().optional(),
});

export const PATCH = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const me = await requireUser("owner");
  const uid = (await params).id;
  const b = schema.parse(await req.json());
  if (b.role) await setRole(me, uid, b.role);
  if (b.isActive !== undefined) await setActive(me, uid, b.isActive);
  if (b.name) await docRef("users", uid).set({ name: b.name }, { merge: true });
  return { ok: true };
});
