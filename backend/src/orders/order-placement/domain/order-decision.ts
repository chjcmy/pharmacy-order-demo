import { randomUUID } from "node:crypto";
import type { Inventory, OrderDetail } from "../../../common/contracts";

export type OrderInput = { itemId: string; quantity: number; parentOrderId?: string; expectedUnitPriceKrw?: number };

export function decideOrder(item: Inventory, input: OrderInput): OrderDetail {
  const at = new Date().toISOString();
  const failed = item.stock < input.quantity;
  const order: OrderDetail = {
    id: randomUUID(),
    itemId: item.id,
    itemName: item.name,
    supplier: item.supplier,
    quantity: input.quantity,
    stockAtDecision: item.stock,
    status: failed ? "FAILED" : "ACCEPTED",
    reasonCode: failed ? "INSUFFICIENT_STOCK" : null,
    reason: failed
      ? `공급처 재고 ${item.stock}개보다 발주 수량 ${input.quantity}개가 많아 접수하지 못했습니다.`
      : `발주 ${input.quantity}개를 접수하고 공급처 재고에서 차감했습니다.`,
    processedAt: at,
    parentOrderId: input.parentOrderId || null,
    events: [
      {
        type: "REQUESTED",
        at,
        message: `${input.quantity}개 발주 요청을 서버가 수신했습니다.`,
      },
      {
        type: failed ? "FAILED" : "ACCEPTED",
        at,
        message: failed
          ? `재고 부족 판정 · 당시 ${item.stock}개 / 요청 ${input.quantity}개`
          : `접수 완료 · 재고 ${item.stock}개 → ${item.stock - input.quantity}개`,
      },
    ],
  };
  return order;
}

export function canReorder(original: OrderDetail, originalProductId: string, newProductId: string): boolean {
  return original.status === "FAILED" && originalProductId === newProductId;
}
