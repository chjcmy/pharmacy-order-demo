import { CheckCircle2, XCircle } from "lucide-react";
import type { Order, OrderCancellation } from "../../types/api";

export const cancellationLabels: Record<OrderCancellation["status"], string> = {
  CANCELLED: "취소 완료",
  RETURN_REQUESTED: "환불 · 회송 요청",
  RETURNING: "환불 · 회송 중",
  REFUND_PENDING: "환불 처리 대기",
};

export default function OrderStatusBadge({ status, shippedAt, receivedAt, cancellation }: Pick<Order, "status" | "shippedAt" | "receivedAt" | "cancellation">) {
  return (
    <span className={`badge ${status === "FAILED" ? "failed" : "accepted"}`}>
      {status === "FAILED" ? <XCircle size={13} /> : <CheckCircle2 size={13} />}{" "}
      {cancellation ? cancellationLabels[cancellation.status]
        : status === "FAILED" ? "발주 실패" : receivedAt ? "도착 완료" : shippedAt ? "출고 완료" : "접수 완료"}
    </span>
  );
}
