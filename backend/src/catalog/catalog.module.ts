import { Module } from "@nestjs/common";
import { MfdsProductClient } from "./infrastructure/mfds-product.client";
import { MfdsShortageClient } from "./infrastructure/mfds-shortage.client";
import { CatalogController } from "./presentation/catalog.controller";
import { DatabaseModule } from "../database/database.module";
import { MembersModule } from "../members/members.module";
import { DrugProductsRepository } from "./infrastructure/drug-products.repository";
import { DrugProductSearchService } from "./application/drug-product-search.service";
import { ProductRegistrationRequestService } from "./application/product-registration-request.service";
import { ProductInterestRepository } from "./infrastructure/product-interest.repository";
import { ProductRegistrationRequestRepository } from "./infrastructure/product-registration-request.repository";
import { ProductInterestController } from "./presentation/product-interest.controller";
import { ProductRegistrationRequestController } from "./presentation/product-registration-request.controller";

@Module({
  imports: [DatabaseModule, MembersModule],
  controllers: [CatalogController, ProductInterestController, ProductRegistrationRequestController],
  providers: [
    MfdsShortageClient,
    MfdsProductClient,
    DrugProductsRepository,
    DrugProductSearchService,
    ProductInterestRepository,
    ProductRegistrationRequestService,
    ProductRegistrationRequestRepository,
  ],
})
export class CatalogModule {}
