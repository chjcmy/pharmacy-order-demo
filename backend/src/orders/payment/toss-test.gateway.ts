import { BadGatewayException, ServiceUnavailableException } from "@nestjs/common";

type Payment = { orderId: string; paymentKey: string; totalAmount: number; status: string; code?: string };

async function toss(path: string, method: string, key?: string, body?: object): Promise<Payment> {
  const secret = process.env.TOSS_SECRET_KEY;
  if (!secret || !/^test_(gsk|sk)_/.test(secret)) throw new ServiceUnavailableException("토스 테스트 시크릿 키를 확인해 주세요.");
  const response = await fetch("https://api.tosspayments.com/v1/payments" + path, {
    method, signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Basic " + Buffer.from(secret + ":").toString("base64"),
      "Content-Type": "application/json", ...(key && { "Idempotency-Key": key }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const result = await response.json() as Payment;
  if (!response.ok) {
    if (path === "/confirm" && result.code === "ALREADY_PROCESSED_PAYMENT" && body && "paymentKey" in body)
      return toss("/" + encodeURIComponent(String(body.paymentKey)), "GET");
    throw new BadGatewayException("테스트 결제 처리 상태를 확인해 주세요. " + (result.code ?? response.status));
  }
  return result;
}

export function confirmPayment(orderId: string, amount: number, paymentKey: string) {
  return toss("/confirm", "POST", orderId, { orderId, amount, paymentKey });
}
export function refundPayment(orderId: string, paymentKey: string) {
  return toss("/" + encodeURIComponent(paymentKey) + "/cancel", "POST", "refund-" + orderId,
    { cancelReason: "발주 조건 변경으로 주문을 접수할 수 없습니다." });
}
