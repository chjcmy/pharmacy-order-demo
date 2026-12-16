import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { RedisModule } from "../redis/redis.module";
import { INVENTORY_USE_CASES, inventoryUseCases } from "./supplier-inventory/application/inventory-use-cases";
import { PostgresInventoryRepository } from "./shared/persistence/postgres-inventory.repository";
import { InventoryController } from "./supplier-inventory/presentation/inventory.controller";
import { OfferPhotoController } from "./company-offers/presentation/offer-photo.controller";
import { CompanyOfferPriceService } from "./company-offer-prices/application/company-offer-price.service";
import { CompanyOffersService } from "./company-offers/application/company-offers.service";
import { CompanyOfferStockRepository } from "./company-offer-stock/persistence/company-offer-stock.repository";
import { CompanyOfferStockService } from "./company-offer-stock/application/company-offer-stock.service";
import { OfferPriceStreamService } from "./company-offer-prices/application/offer-price-stream.service";
import { S3OfferPhotoStore } from "./company-offers/integrations/s3-offer-photo-store";
import { CompanyOfferPriceRepository } from "./company-offer-prices/persistence/company-offer-price.repository";
import { CompanyOffersRepository } from "./company-offers/persistence/company-offers.repository";
import { SupplierInventoryRepository } from "./supplier-inventory/persistence/supplier-inventory.repository";
import { OfferPriceCache } from "./company-offer-prices/integrations/offer-price-cache";

@Module({
  imports: [DatabaseModule, RedisModule],
  controllers: [InventoryController, OfferPhotoController],
  providers: [
    PostgresInventoryRepository,
    S3OfferPhotoStore,
    CompanyOffersRepository,
    CompanyOfferPriceRepository,
    SupplierInventoryRepository,
    CompanyOffersService,
    CompanyOfferPriceService,
    CompanyOfferStockRepository,
    CompanyOfferStockService,
    OfferPriceStreamService,
    OfferPriceCache,
    { provide: INVENTORY_USE_CASES, useFactory: inventoryUseCases, inject: [PostgresInventoryRepository, SupplierInventoryRepository] },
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
