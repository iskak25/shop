"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SignIn } from "@/components/SignIn";
import { api } from "@/lib/api";
import { signOutClient } from "@/lib/firebase-client";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");

  const done = async (role: string) => {
    if (role === "customer") {
      // аккаунт без роли сотрудника в админку не пускаем и сессию закрываем
      await api("/api/auth/logout", { method: "POST", body: {} }).catch(() => {});
      await signOutClient();
      setError("У этого аккаунта нет доступа к админке. Попросите владельца назначить вам роль и войдите снова.");
      return;
    }
    router.replace("/admin");
  };

  return (
    <div className="login glass-light stack">
      <h1 className="display h2">Вход в админ-панель</h1>
      <p className="muted small">Для сотрудников: войдите через Google-аккаунт, который владелец указал при выдаче доступа.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      <SignIn phone={false} onDone={done} />
    </div>
  );
}
