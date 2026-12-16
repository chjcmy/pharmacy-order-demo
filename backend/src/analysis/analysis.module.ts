import { Module } from "@nestjs/common";
import { InventoryModule } from "../inventory/inventory.module";
import { INVENTORY_USE_CASES, type InventoryQueries } from "../inventory/supplier-inventory/application/inventory-use-cases";
import { MembersModule } from "../members/members.module";
import { OrdersModule } from "../orders/orders.module";
import { ORDERS_USE_CASES, type OrderQueries } from "../orders/application/orders.service";
import { AnalysisService } from "./order-analysis/application/analysis.service";
import { configuredAnalysisModel } from "./order-analysis/integrations/openai-analysis-model";
import { AnalysisController } from "./order-analysis/presentation/analysis.controller";

@Module({
  imports: [OrdersModule, InventoryModule, MembersModule],
  controllers: [AnalysisController],
  providers: [{
    provide: AnalysisService,
    useFactory: (orders: OrderQueries, inventory: InventoryQueries) => new AnalysisService({
      order: (id, memberId) => orders.order(id, memberId),
      inventory: (id) => inventory.inventory(id),
    }, configuredAnalysisModel()),
    inject: [ORDERS_USE_CASES, INVENTORY_USE_CASES],
  }],
})
export class AnalysisModule {}
