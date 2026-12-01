import { memberPharmacyCoordinatesMigration } from "./members/infrastructure/migrations/015-member-pharmacy-coordinates";
import { catalogMigration } from "./catalog/infrastructure/migrations/001-catalog";
import { inventoryMigration } from "./inventory/infrastructure/migrations/002-supplier-offers";
import { ordersMigration } from "./orders/infrastructure/migrations/003-orders";
import { membersMigration } from "./members/infrastructure/migrations/004-members";
import { memberPharmacyAddressMigration } from "./members/infrastructure/migrations/006-member-pharmacy-address";
import { importMigration } from "./scripts/import-migration";
import { drugProductsMigration } from "./catalog/infrastructure/migrations/007-drug-products";
import { linkDrugProductsMigration } from "./catalog/infrastructure/migrations/008-link-drug-products";
import { pharmaceuticalCompaniesMigration } from "./catalog/infrastructure/migrations/009-pharmaceutical-companies";
import { removeDemoInventoryMigration } from "./inventory/infrastructure/migrations/010-remove-demo-inventory";
import { companyMembersMigration } from "./members/infrastructure/migrations/011-company-members";
import { adminMembersMigration } from "./members/infrastructure/migrations/012-admin-members";
import { memberBusinessDocumentMigration } from "./members/infrastructure/migrations/013-member-business-document";

import { pharmacyInventoryMigration } from "./orders/infrastructure/migrations/014-pharmacy-inventory";

import { orderReturnsMigration } from "./orders/infrastructure/migrations/016-order-returns";
import { supplierOfferSalesPauseMigration } from "./inventory/infrastructure/migrations/017-supplier-offer-sales-pause";
import { supplierOfferPhotosMigration } from "./inventory/infrastructure/migrations/018-supplier-offer-photos";
import { supplierOfferPhotoObjectKeyMigration } from "./inventory/infrastructure/migrations/019-supplier-offer-photo-object-key";
import { supplierOfferPriceMigration } from "./inventory/infrastructure/migrations/020-supplier-offer-price";
import { orderPriceMigration } from "./orders/infrastructure/migrations/021-order-price";
import { pharmacyProductInterestMigration } from "./catalog/infrastructure/migrations/022-pharmacy-product-interest";
import { pharmacyProductRegistrationRequestsMigration } from "./catalog/infrastructure/migrations/023-pharmacy-product-registration-requests";

export const appMigrations = [
  catalogMigration,
  inventoryMigration,
  ordersMigration,
  membersMigration,
  importMigration,
  memberPharmacyAddressMigration,
  drugProductsMigration,
  linkDrugProductsMigration,
  pharmaceuticalCompaniesMigration,
  removeDemoInventoryMigration,
  companyMembersMigration,
  adminMembersMigration,
  memberBusinessDocumentMigration,
  pharmacyInventoryMigration,
  memberPharmacyCoordinatesMigration,
  orderReturnsMigration,
  supplierOfferSalesPauseMigration,
  supplierOfferPhotosMigration,
  supplierOfferPhotoObjectKeyMigration,
  supplierOfferPriceMigration,
  orderPriceMigration,
  pharmacyProductInterestMigration,
  pharmacyProductRegistrationRequestsMigration,
];
