"use client";

import Link from "next/link";
import { useState } from "react";
import { GlassButton } from "@/components/glass";
import { api } from "@/lib/api";
import { authMessage, signInWithGoogle } from "@/lib/firebase-client";

/** Вход через Firebase (Google). onDone получает роль из серверной сессии. */
export function SignIn({ onDone }: { onDone: (role: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [agree, setAgree] = useState(false);

  const finish = async (idToken: string) => {
    const r = await api<{ role: string }>("/api/auth/session", { body: { idToken, consent: agree } });
    onDone(r.role);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { setErr(authMessage(e)); } finally { setBusy(false); }
  };

  const google = () => run(async () => finish(await signInWithGoogle()));

  return (
    <div className="stack">
      <label className="consent">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>
          Я согласен(на) на сбор, хранение и обработку моих персональных данных (имя, телефон, email, адрес, история заказов) на условиях{" "}
          <Link href="/privacy" target="_blank">политики конфиденциальности</Link>
        </span>
      </label>
      <GlassButton type="button" block onClick={google} disabled={busy || !agree}>Войти через Google</GlassButton>
      {err && <p className="field__err" role="alert">{err}</p>}
    </div>
  );
}
