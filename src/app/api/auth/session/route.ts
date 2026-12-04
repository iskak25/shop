import { z } from "zod";
import { handle } from "@/server/http";
import { createSession } from "@/server/auth";

/** Обмен ID-токена Firebase (после входа через Google или SMS) на серверную сессию. */
export const POST = handle(async (req: Request) => {
  const { idToken, consent } = z.object({ idToken: z.string().min(20), consent: z.boolean().optional() }).parse(await req.json());
  return createSession(idToken, consent === true);
});
