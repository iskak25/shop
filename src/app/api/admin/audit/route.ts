import { col, dateOf } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";

export const GET = handle(async () => {
  await requireUser("owner");
  const [snap, users] = await Promise.all([col("auditLog").orderBy("createdAt", "desc").limit(200).get(), col("users").select("name", "email").get()]);
  const names = new Map(users.docs.map((u) => [u.id, u.data().name || u.data().email || u.id]));
  return {
    log: snap.docs.map((d) => {
      const r = d.data();
      return { id: d.id, action: r.action, entity: r.entity, entityId: r.entityId, before: r.before, after: r.after, createdAt: dateOf(r.createdAt), user: r.userId ? names.get(r.userId) ?? r.userId : "система" };
    }),
  };
});
