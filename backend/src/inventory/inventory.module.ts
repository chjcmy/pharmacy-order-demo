import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { RedisModule } from "../redis/redis.module";
import { INVENTORY_USE_CASES, inventoryUseCases } from "./application/inventory-use-cases";
import { PostgresInventoryRepository } from "./persistence/postgres-inventory.repository";
import { InventoryController } from "./supplier-inventory/presentation/inventory.controller";
import { OfferPhotoController } from "./company-offers/presentation/offer-photo.controller";
import { CompanyOfferPriceService } from "./company-offer-prices/application/company-offer-price.service";
import { CompanyOffersService } from "./company-offers/application/company-offers.service";
import { CompanyOfferStockService } from "./company-offer-stock/application/company-offer-stock.service";
import { OfferPriceStreamService } from "./company-offer-prices/application/offer-price-stream.service";
import { S3OfferPhotoStore } from "./company-offers/integrations/s3-offer-photo-store";
import { OfferPriceCache } from "./company-offer-prices/integrations/offer-price-cache";

@Module({
  imports: [DatabaseModule, RedisModule],
  controllers: [InventoryController, OfferPhotoController],
  providers: [
    PostgresInventoryRepository,
    S3OfferPhotoStore,
    CompanyOffersService,
    CompanyOfferPriceService,
    CompanyOfferStockService,
    OfferPriceStreamService,
    OfferPriceCache,
    { provide: INVENTORY_USE_CASES, useFactory: inventoryUseCases, inject: [PostgresInventoryRepository] },
  ],
  exports: [
    INVENTORY_USE_CASES,
    PostgresInventoryRepository,
    CompanyOffersService,
    CompanyOfferPriceService,
    CompanyOfferStockService,
    OfferPriceStreamService,
  ],
})
export class InventoryModule {}
