import { PHARMACY_GEOCODER } from "./application/pharmacy-geocoder";
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { MEMBER_STORE } from "./application/member-store";
import { BUSINESS_DOCUMENT_STORE } from "./application/business-document-store";
import { MembersService } from "./application/members.service";
import { KakaoPharmacySearch } from "./infrastructure/kakao-pharmacy-search";
import { MembersRepository } from "./infrastructure/members.repository";
import { MembersController } from "./presentation/members.controller";
import { AdminOverviewController } from "./presentation/admin-overview.controller";
import { BusinessRegistrationOcr } from "./infrastructure/business-registration-ocr";
import { NtsBusinessRegistration } from "./infrastructure/nts-business-registration";
import { S3BusinessDocumentStore } from "./infrastructure/s3-business-document-store";
import { InventoryModule } from "../inventory/inventory.module";
import { CompanyOffersController } from "../inventory/presentation/company-offers.controller";
import { OrdersModule } from "../orders/orders.module";
import { MemberOrdersController } from "../orders/presentation/member-orders.controller";
import { OrdersController } from "../orders/presentation/orders.controller";

@Module({
  imports: [DatabaseModule, InventoryModule, OrdersModule],
  controllers: [MembersController, AdminOverviewController, OrdersController, MemberOrdersController, CompanyOffersController],
  exports: [MembersService],
  providers: [MembersService, KakaoPharmacySearch, BusinessRegistrationOcr, NtsBusinessRegistration, MembersRepository,
    { provide: PHARMACY_GEOCODER, useExisting: KakaoPharmacySearch },
    { provide: MEMBER_STORE, useExisting: MembersRepository },
    { provide: BUSINESS_DOCUMENT_STORE, useClass: S3BusinessDocumentStore }],
})
export class MembersModule {}
