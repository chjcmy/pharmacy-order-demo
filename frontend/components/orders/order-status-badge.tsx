import { CheckCircle2, XCircle } from "lucide-react";
import type { Order } from "../../types/api";

export default function OrderStatusBadge({ status, shippedAt, receivedAt }: Pick<Order, "status" | "shippedAt" | "receivedAt">) {
  return (
    <span className={`badge ${status === "FAILED" ? "failed" : "accepted"}`}>
      {status === "FAILED" ? <XCircle size={13} /> : <CheckCircle2 size={13} />}{" "}
      {status === "FAILED" ? "발주 실패" : receivedAt ? "도착 완료" : shippedAt ? "출고 완료" : "접수 완료"}
    </span>
  );
}
