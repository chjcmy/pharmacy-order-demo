import type { Inventory, OrderDetail } from "../../../common/contracts";

export function explainOrder(o: OrderDetail, i: Inventory) {
  return {
        summary:
          o.status === "FAILED"
            ? `발주 당시 공급처 재고는 ${o.stockAtDecision}개였고 요청 수량은 ${o.quantity}개여서 ${o.quantity - o.stockAtDecision}개가 부족했습니다. 현재 조회 재고는 ${i.stock}개입니다. 현재 재고가 달라져도 당시 실패 기록은 바뀌지 않습니다.`
            : `발주 당시 재고 ${o.stockAtDecision}개로 요청 수량 ${o.quantity}개를 충족해 접수되었습니다. 현재 조회 재고는 ${i.stock}개입니다. 이 주문은 이미 접수되었으므로 중복 발주에 유의하세요.`,
        nextAction:
          o.status === "ACCEPTED"
            ? "접수된 주문의 후속 처리 상태를 공급처에 확인하세요."
            : i.stock >= o.quantity
              ? "현재 조회 재고로는 같은 수량의 재발주를 검토할 수 있습니다. 운영자가 수량을 확인하고 직접 재발주하세요. 실제 접수 시 서버가 재고를 다시 판정합니다."
              : "공급처 입고 일정을 확인하거나 발주 수량을 조정하세요. 재발주 여부는 운영자가 결정하며 접수 시 재고를 다시 확인합니다.",
      };
}
