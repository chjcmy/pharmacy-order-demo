import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { InventoryModule } from "../inventory/inventory.module";
import { ORDER_REPOSITORY, ORDERS_USE_CASES, OrdersService } from "./application/orders.service";
import { PostgresOrderRepository } from "./persistence/postgres-order.repository";

@Module({
  imports: [DatabaseModule, InventoryModule],
  providers: [
    PostgresOrderRepository,
    { provide: ORDER_REPOSITORY, useExisting: PostgresOrderRepository },
    OrdersService,
    { provide: ORDERS_USE_CASES, useExisting: OrdersService },
  ],
  exports: [ORDERS_USE_CASES, OrdersService, PostgresOrderRepository],
})
export class OrdersModule {}
