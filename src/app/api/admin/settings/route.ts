import { z } from "zod";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";
import { allSettings, audit, saveSettings } from "@/server/support";

export const GET = handle(async () => {
  await requireUser("owner");
  return { settings: await allSettings() };
});

export const PUT = handle(async (req: Request) => {
  const u = await requireUser("owner");
  const b = z.record(z.string(), z.string()).parse(await req.json());
  const before = await allSettings();
  const next = Object.fromEntries(Object.entries(b).filter(([k]) => k in before));
  await saveSettings(next);
  await audit(u.id, "settings.update", "settings", null, before, next);
  return { ok: true };
});
