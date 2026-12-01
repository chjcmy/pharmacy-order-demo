import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { INVENTORY_USE_CASES, inventoryUseCases } from "./application/inventory-use-cases";
import { PostgresInventoryRepository } from "./infrastructure/postgres-inventory.repository";
import { InventoryController } from "./presentation/inventory.controller";
import { OfferPhotoController } from "./presentation/offer-photo.controller";
import { S3OfferPhotoStore } from "./infrastructure/s3-offer-photo-store";

@Module({
  imports: [DatabaseModule],
  controllers: [InventoryController, OfferPhotoController],
  providers: [
    PostgresInventoryRepository,
    S3OfferPhotoStore,
    { provide: INVENTORY_USE_CASES, useFactory: inventoryUseCases, inject: [PostgresInventoryRepository] },
  ],
  exports: [INVENTORY_USE_CASES, PostgresInventoryRepository],
})
export class InventoryModule {}
