import { Module } from "@nestjs/common";
import { MfdsProductClient } from "./drug-product-search/integrations/mfds-product.client";
import { MfdsShortageClient } from "./supply-shortages/integrations/mfds-shortage.client";
import { SupplyShortagesController } from "./supply-shortages/presentation/supply-shortages.controller";
import { CatalogController } from "./drug-product-search/presentation/catalog.controller";
import { DatabaseModule } from "../database/database.module";
import { MembersModule } from "../members/members.module";
import { DrugProductsRepository } from "./drug-product-search/persistence/drug-products.repository";
import { DrugProductSearchService } from "./drug-product-search/application/drug-product-search.service";
import { ProductRegistrationRequestService } from "./product-registration-requests/application/product-registration-request.service";
import { ProductInterestService } from "./product-interest/application/product-interest.service";
import { ProductInterestRepository } from "./product-interest/persistence/product-interest.repository";
import { ProductRegistrationRequestRepository } from "./product-registration-requests/persistence/product-registration-request.repository";
import { ProductInterestController } from "./product-interest/presentation/product-interest.controller";
import { ProductRegistrationRequestController } from "./product-registration-requests/presentation/product-registration-request.controller";

@Module({
  imports: [DatabaseModule, MembersModule],
  controllers: [CatalogController, SupplyShortagesController, ProductInterestController, ProductRegistrationRequestController],
  providers: [
    MfdsShortageClient,
    MfdsProductClient,
    DrugProductsRepository,
    DrugProductSearchService,
    ProductInterestRepository,
    ProductInterestService,
    ProductRegistrationRequestService,
    ProductRegistrationRequestRepository,
  ],
})
export class CatalogModule {}
