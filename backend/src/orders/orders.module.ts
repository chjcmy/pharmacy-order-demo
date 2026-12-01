import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { InventoryModule } from "../inventory/inventory.module";
import { ORDER_REPOSITORY, ORDERS_USE_CASES, OrdersService } from "./application/orders.service";
import { PostgresOrderRepository } from "./infrastructure/postgres-order.repository";

@Module({
  imports: [DatabaseModule, InventoryModule],
  providers: [
    PostgresOrderRepository,
    { provide: ORDER_REPOSITORY, useExisting: PostgresOrderRepository },
    { provide: ORDERS_USE_CASES, useClass: OrdersService },
  ],
  exports: [ORDERS_USE_CASES, PostgresOrderRepository],
})
export class OrdersModule {}
