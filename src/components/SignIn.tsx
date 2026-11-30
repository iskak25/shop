"use client";

import { useRef, useState, type FormEvent } from "react";
import { GlassButton, GlassInput } from "@/components/glass";
import { api } from "@/lib/api";
import { authMessage, signInWithGoogle, startPhoneSignIn } from "@/lib/firebase-client";

/** Вход через Firebase: Google и (для покупателей) SMS-код. onDone получает роль из серверной сессии. */
export function SignIn({ phone = true, onDone }: { phone?: boolean; onDone: (role: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [number, setNumber] = useState("+996");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const confirm = useRef<((c: string) => Promise<string>) | null>(null);

  const finish = async (idToken: string) => {
    const r = await api<{ role: string }>("/api/auth/session", { body: { idToken } });
    onDone(r.role);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { setErr(authMessage(e)); } finally { setBusy(false); }
  };

  const google = () => run(async () => finish(await signInWithGoogle()));
  const sendCode = (e?: FormEvent) => {
    e?.preventDefault();
    return run(async () => {
      confirm.current = await startPhoneSignIn(number.replace(/\s/g, ""), "recaptcha-box");
      setSent(true); setCode("");
    });
  };
  const verify = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => { if (confirm.current) await finish(await confirm.current(code)); });
  };

  return (
    <div className="stack">
      <GlassButton type="button" block onClick={google} disabled={busy}>Войти через Google</GlassButton>
      {phone && (
        <>
          <p className="small muted" style={{ textAlign: "center", margin: 0 }}>или по номеру телефона</p>
          {!sent ? (
            <form onSubmit={sendCode} className="stack" noValidate>
              <GlassInput id="si-phone" type="tel" inputMode="tel" autoComplete="tel" label="Телефон" placeholder="+996700123456" value={number} onChange={(e) => setNumber(e.target.value)} />
              <GlassButton type="submit" variant="glass" block disabled={busy || number.replace(/\D/g, "").length < 11}>Получить код по SMS</GlassButton>
            </form>
          ) : (
            <form onSubmit={verify} className="stack" noValidate>
              <GlassInput id="si-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} label={`Код из SMS на ${number}`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              <GlassButton type="submit" block disabled={busy || code.length !== 6}>Подтвердить</GlassButton>
              <button type="button" className="linklike" onClick={() => { setSent(false); confirm.current = null; setErr(""); }}>Изменить номер</button>
            </form>
          )}
        </>
      )}
      {err && <p className="field__err" role="alert">{err}</p>}
      <div id="recaptcha-box" />
    </div>
  );
}
