import { Module } from "@nestjs/common";
import { MfdsProductClient } from "./infrastructure/mfds-product.client";
import { MfdsShortageClient } from "./infrastructure/mfds-shortage.client";
import { CatalogController } from "./presentation/catalog.controller";
import { DatabaseModule } from "../database/database.module";
import { DrugProductsRepository } from "./infrastructure/drug-products.repository";
import { DrugProductSearchService } from "./application/drug-product-search.service";

@Module({
  imports: [DatabaseModule],
  controllers: [CatalogController],
  providers: [MfdsShortageClient, MfdsProductClient, DrugProductsRepository, DrugProductSearchService],
})
export class CatalogModule {}
