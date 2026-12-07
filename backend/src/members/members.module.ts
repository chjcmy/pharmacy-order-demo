import { OrderPaymentController } from "../orders/payment/order-payment.controller";
import { OrderPaymentRepository } from "../orders/payment/persistence/order-payment.repository";
import { OrderPaymentService } from "../orders/payment/order-payment.service";
import { PHARMACY_GEOCODER } from "./pharmacy-search/application/pharmacy-geocoder";
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { MEMBER_STORE } from "./application/member-store";
import { BUSINESS_DOCUMENT_STORE } from "./pharmacy-signup/application/business-document-store";
import { MembersService } from "./application/members.service";
import { KakaoPharmacySearch } from "./pharmacy-search/integrations/kakao-pharmacy-search";
import { MembersRepository } from "./persistence/members.repository";
import { MemberAuthController } from "./member-auth/presentation/member-auth.controller";
import { PharmacySearchController } from "./pharmacy-search/presentation/pharmacy-search.controller";
import { PharmacySignupController } from "./pharmacy-signup/presentation/pharmacy-signup.controller";
import { AdminOverviewService } from "./admin-overview/application/admin-overview.service";
import { AdminOverviewController } from "./admin-overview/presentation/admin-overview.controller";
import { BusinessRegistrationOcr } from "./pharmacy-signup/integrations/business-registration-ocr";
import { NtsBusinessRegistration } from "./pharmacy-signup/integrations/nts-business-registration";
import { S3BusinessDocumentStore } from "./pharmacy-signup/integrations/s3-business-document-store";
import { InventoryModule } from "../inventory/inventory.module";
import { CompanyOffersController } from "../inventory/company-offers/presentation/company-offers.controller";
import { CompanyOfferPricesController } from "../inventory/company-offer-prices/presentation/company-offer-prices.controller";
import { CompanyOfferStockController } from "../inventory/company-offer-stock/presentation/company-offer-stock.controller";
import { OrderLifecycleController } from "../orders/order-lifecycle/presentation/order-lifecycle.controller";
import { OrderReturnsController } from "../orders/order-returns/presentation/order-returns.controller";
import { PharmacyInventoryController } from "../orders/pharmacy-inventory/presentation/pharmacy-inventory.controller";
import { OrdersModule } from "../orders/orders.module";
import { OrdersController } from "../orders/order-placement/presentation/orders.controller";

@Module({
  imports: [DatabaseModule, InventoryModule, OrdersModule],
  controllers: [
    MemberAuthController, PharmacySearchController, PharmacySignupController, AdminOverviewController,
    OrderPaymentController, OrdersController, OrderLifecycleController, OrderReturnsController, PharmacyInventoryController,
    CompanyOffersController, CompanyOfferPricesController, CompanyOfferStockController,
  ],
  exports: [MembersService],
  providers: [OrderPaymentService, OrderPaymentRepository, MembersService, AdminOverviewService, KakaoPharmacySearch, BusinessRegistrationOcr, NtsBusinessRegistration, MembersRepository,
    { provide: PHARMACY_GEOCODER, useExisting: KakaoPharmacySearch },
    { provide: MEMBER_STORE, useExisting: MembersRepository },
    { provide: BUSINESS_DOCUMENT_STORE, useClass: S3BusinessDocumentStore }],
})
export class MembersModule {}
