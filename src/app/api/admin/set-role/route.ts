import { z } from "zod";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { setRole } from "@/server/staff";

const schema = z.object({ uid: z.string().min(1), role: z.enum(["owner", "manager", "storekeeper", "cashier", "customer"]) });

/** Назначить роль (только владелец): снять роль сотрудника = выставить customer. */
export const POST = handle(async (req: Request) => {
  const me = await requireUser("owner");
  const b = schema.parse(await req.json());
  await setRole(me, b.uid, b.role);
  return { ok: true };
});
