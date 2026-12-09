import { BadGatewayException, Logger, ServiceUnavailableException } from "@nestjs/common";

type Payment = { orderId: string; paymentKey: string; totalAmount: number; status: string; code?: string };
const logger = new Logger("TossTestGateway");

async function toss(path: string, method: string, key?: string, body?: object, retryRead = true): Promise<Payment> {
  const secret = process.env.TOSS_SECRET_KEY;
  if (!secret || !/^test_(gsk|sk)_/.test(secret)) throw new ServiceUnavailableException("토스 테스트 시크릿 키를 확인해 주세요.");
  const response = await fetch("https://api.tosspayments.com/v1/payments" + path, {
    method, signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Basic " + Buffer.from(secret + ":").toString("base64"),
      "Content-Type": "application/json", ...(key && { "Idempotency-Key": key }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  let result: Payment;
  try {
    result = await response.json() as Payment;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const operation = method === "GET" ? "lookup" : path === "/confirm" ? "confirm" : "cancel";
    logger.warn(`Invalid JSON from Toss: ${operation}, HTTP ${response.status}, content-type ${response.headers.get("content-type") ?? "unknown"}`);
    if (method === "GET" && retryRead) return toss(path, method, key, body, false);
    throw new BadGatewayException("토스 응답을 읽지 못했습니다. 잠시 후 결제 상태를 다시 확인해 주세요.");
  }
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

export async function refundAcceptedPayment(orderId: string, paymentKey: string, amount: number) {
  const path = "/" + encodeURIComponent(paymentKey);
  const verify = (payment: Payment) => {
    if (payment.orderId !== orderId || payment.paymentKey !== paymentKey || payment.totalAmount !== amount) {
      throw new BadGatewayException("토스 결제 정보가 일치하지 않습니다.");
    }
  };
  const current = await toss(path, "GET");
  verify(current);
  if (current.status === "CANCELED") return;
  if (current.status !== "DONE" && current.status !== "PARTIAL_CANCELED") {
    throw new BadGatewayException("취소 가능한 토스 결제 상태를 확인하지 못했습니다.");
  }
  const canceled = await refundPayment(orderId, paymentKey);
  verify(canceled);
  if (canceled.status !== "CANCELED") {
    throw new BadGatewayException("토스 전액 취소를 확인하지 못했습니다.");
  }
}
