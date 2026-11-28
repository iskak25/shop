"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check } from "lucide-react";
import { Reveal } from "@/components/glass";
import { fmt } from "@/lib/data";

type Phase = "wait" | "paid" | "fail";

function ReturnInner() {
  const search = useSearchParams();
  const pid = search.get("pid") ?? "";
  const [phase, setPhase] = useState<Phase>("wait");
  const [info, setInfo] = useState<{ orderNumber: string; total: number } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setPhase("wait");
    let cancelled = false;
    // Finik сообщает итог только вебхуком, поэтому опрашиваем наш статус до 45 секунд
    const deadline = Date.now() + 45_000;
    (async () => {
      while (!cancelled && Date.now() < deadline) {
        try {
          const res = await fetch(`/api/pay/status?pid=${encodeURIComponent(pid)}`, { cache: "no-store" });
          const data = (await res.json().catch(() => null)) as { status?: string; orderNumber?: string; total?: number } | null;
          if (data?.orderNumber) setInfo({ orderNumber: data.orderNumber, total: data.total ?? 0 });
          if (data?.status === "paid") { if (!cancelled) setPhase("paid"); return; }
          if (data?.status === "failed" || data?.status === "cancelled") { if (!cancelled) setPhase("fail"); return; }
        } catch { /* повторим */ }
        await new Promise((r) => window.setTimeout(r, 1500));
      }
      if (!cancelled) setPhase("fail");
    })();
    return () => { cancelled = true; };
  }, [pid, retry]);

  return (
    <div className="page">
      <Reveal className="success glass-light">
        {phase === "paid" && <div className="check"><Check size={32} strokeWidth={1.75} /></div>}
        <h1 className="display h2">
          {phase === "paid" ? `Заказ № ${info?.orderNumber} оплачен` : phase === "fail" ? "Оплата не подтверждена" : "Проверяем оплату…"}
        </h1>
        <p className="muted" style={{ margin: "12px 0 24px" }}>
          {phase === "paid"
            ? `Сумма ${fmt(info?.total ?? 0)}. Менеджер свяжется с вами для доставки или выдачи.`
            : phase === "fail"
              ? `Платёж не прошёл или ещё обрабатывается${info ? ` (заказ № ${info.orderNumber})` : ""}. Если деньги списались, напишите нам с номером заказа.`
              : "Это занимает несколько секунд. Не закрывайте страницу."}
        </p>
        {phase === "fail" && <button type="button" className="btn" onClick={() => setRetry((v) => v + 1)} style={{ marginRight: 12 }}>Проверить ещё раз</button>}
        <Link href="/catalog" className="btn btn--primary">Продолжить покупки</Link>
      </Reveal>
    </div>
  );
}

export default function PayReturnPage() {
  return <Suspense><ReturnInner /></Suspense>;
}
