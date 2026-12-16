import { ServiceUnavailableException } from "@nestjs/common";
import type { Analysis, Inventory, OrderDetail } from "../../../common/contracts";
import type { InventoryQueries } from "../../../inventory/supplier-inventory/application/inventory-use-cases";
import type { OrderQueries } from "../../../orders/application/orders.service";
import { explainOrder } from "../domain/explain-order";
import type { AnalysisAnswer, AnalysisModel } from "./analysis-model";

type AnalysisReadStore = Pick<OrderQueries, "order"> & Pick<InventoryQueries, "inventory">;

export class AnalysisService {
  readonly mode: "demo" | "ai";

  constructor(
    private readonly store: AnalysisReadStore,
    private readonly model?: AnalysisModel,
  ) {
    this.mode = model ? "ai" : "demo";
  }

  async analyze(orderId: string, memberId: string): Promise<Analysis> {
    // Resolve identity before the model runs. Tools are scoped to this order and cannot mutate data.
    const selected = await this.store.order(orderId, memberId);
    let order: OrderDetail | undefined;
    let inventory: Inventory | undefined;
    let inventoryReadAt = "";
    const toolTrace: Analysis["toolTrace"] = [];
    const execute = async (name: string) => {
      const at = new Date().toISOString();
      if (name === "get_order_history") {
        order = await this.store.order(orderId, memberId);
        toolTrace.push({ name, at });
        return order;
      }
      if (name === "get_current_inventory") {
        inventory = await this.store.inventory(selected.itemId);
        inventoryReadAt = at;
        toolTrace.push({ name, at });
        return { ...inventory, readAt: at };
      }
      throw new Error("허용되지 않은 도구");
    };
    let answer: AnalysisAnswer;
    if (this.model) {
      try {
        answer = await this.model.explain(execute, () => Boolean(order && inventory));
        if (!order || !inventory) throw new Error("조회 근거가 없습니다.");
      } catch {
        throw new ServiceUnavailableException(
          "AI 분석을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요. 주문 기록과 재고는 변경되지 않았습니다.",
        );
      }
    } else {
      await execute("get_order_history");
      await execute("get_current_inventory");
      answer = explainOrder(order!, inventory!);
    }
    return {
      mode: this.mode,
      ...answer,
      evidence: { order: order!, inventory: inventory!, inventoryReadAt },
      toolTrace,
      analyzedAt: new Date().toISOString(),
    };
  }
}
