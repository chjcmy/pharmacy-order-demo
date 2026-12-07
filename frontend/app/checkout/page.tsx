"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ANONYMOUS, loadTossPayments } from "@tosspayments/tosspayments-sdk";

type Checkout = { orderId: string; orderName: string; amount: number };

export default function CheckoutPage() {
  const [intent, setIntent] = useState<Checkout>();
  const [pay, setPay] = useState<() => Promise<void>>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("결제 정보를 확인하고 있어요.");

  useEffect(() => {
    let active = true;
    async function start() {
      const query = new URLSearchParams(location.search);
      if (query.get("result") === "fail") throw new Error(query.get("message") || "결제를 완료하지 못했습니다.");
      if (query.get("result") === "success") {
        const response = await fetch("/api/members/payment-confirm", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentKey: query.get("paymentKey"), orderId: query.get("orderId"), amount: Number(query.get("amount")) }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "승인 상태를 확인해 주세요. 이 페이지를 새로고침하면 다시 확인합니다.");
        if (active) {
          sessionStorage.removeItem("onyu.checkout");
          location.replace("/orders/" + encodeURIComponent(result.id));
        }
        return;
      }
      const saved = sessionStorage.getItem("onyu.checkout");
      if (!saved) throw new Error("새 발주에서 결제할 품목을 선택해 주세요.");
      const order: Checkout = JSON.parse(saved);
      const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY;
      if (!clientKey || !/^test_(ck|gck)_/.test(clientKey)) {
        throw new Error("토스 테스트 클라이언트 키(test_ck_ 또는 test_gck_)를 확인해 주세요.");
      }
      setIntent(order);
      const toss = await loadTossPayments(clientKey);
      if (!active) return;
      const request = {
        orderId: order.orderId,
        orderName: order.orderName,
        successUrl: location.origin + "/checkout?result=success",
        failUrl: location.origin + "/checkout?result=fail",
      };
      const amount = { currency: "KRW" as const, value: order.amount };
      if (clientKey.startsWith("test_ck_")) {
        const payment = toss.payment({ customerKey: ANONYMOUS });
        setPay(() => async () => {
          await payment.requestPayment({ ...request, method: "CARD", amount });
        });
      } else {
        const widgets = toss.widgets({ customerKey: ANONYMOUS });
        await widgets.setAmount(amount);
        if (!active) return;
        await Promise.all([
          widgets.renderPaymentMethods({ selector: "#methods" }),
          widgets.renderAgreement({ selector: "#agreement" }),
        ]);
        if (!active) return;
        setPay(() => async () => { await widgets.requestPayment(request); });
      }
      setMessage("");
    }
    start().catch(error => { if (active) setMessage(error instanceof Error ? error.message : "결제를 준비하지 못했습니다."); });
    return () => { active = false; };
  }, []);

  return <main style={{maxWidth:680, margin:"3rem auto", padding:"1rem"}}>
    <Link href="/">← 새 발주</Link>
    <h1>발주 테스트 결제</h1>
    {intent && <p>{intent.orderName} · <strong>{intent.amount.toLocaleString("ko-KR")}원</strong></p>}
    <div id="methods" /><div id="agreement" />
    <p role="status">{message}</p>
    {intent && <button disabled={!pay || busy} onClick={async () => {
      if (!pay || busy) return;
      setBusy(true);
      setMessage("결제창을 열고 있어요.");
      try { await pay(); }
      catch (error) { setMessage(error instanceof Error ? error.message : "결제를 완료하지 못했습니다."); }
      finally { setBusy(false); }
    }}>{intent.amount.toLocaleString("ko-KR")}원 테스트 결제</button>}
  </main>;
}
