import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { INVENTORY_USE_CASES, inventoryUseCases } from "./application/inventory-use-cases";
import { PostgresInventoryRepository } from "./infrastructure/postgres-inventory.repository";
import { InventoryController } from "./presentation/inventory.controller";

@Module({
  imports: [DatabaseModule],
  controllers: [InventoryController],
  providers: [
    PostgresInventoryRepository,
    { provide: INVENTORY_USE_CASES, useFactory: inventoryUseCases, inject: [PostgresInventoryRepository] },
  ],
  exports: [INVENTORY_USE_CASES, PostgresInventoryRepository],
})
export class InventoryModule {}
