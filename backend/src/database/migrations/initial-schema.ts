import type { TableOptions } from "typeorm";
import { dataImportsTable } from "./initial-schema/data-imports.table";
import { drugProductsTable } from "./initial-schema/drug-products.table";
import { inventoryChangesTable } from "./initial-schema/inventory-changes.table";
import { inventoryLegacyTable } from "./initial-schema/inventory-legacy.table";
import { memberSessionsTable } from "./initial-schema/member-sessions.table";
import { membersTable } from "./initial-schema/members.table";
import { orderReturnsTable } from "./initial-schema/order-returns.table";
import { ordersTable } from "./initial-schema/orders.table";
import { pharmaceuticalCompaniesTable } from "./initial-schema/pharmaceutical-companies.table";
import { pharmacyInventoryTable } from "./initial-schema/pharmacy-inventory.table";
import { pharmacyProductInterestTable } from "./initial-schema/pharmacy-product-interest.table";
import { pharmacyProductRegistrationRequestsTable } from "./initial-schema/pharmacy-product-registration-requests.table";
import { productsTable } from "./initial-schema/products.table";
import { supplierOfferPhotosTable } from "./initial-schema/supplier-offer-photos.table";
import { supplierOffersTable } from "./initial-schema/supplier-offers.table";
import { suppliersTable } from "./initial-schema/suppliers.table";

export const initialSchema: TableOptions[] = [
  dataImportsTable,
  drugProductsTable,
  inventoryChangesTable,
  inventoryLegacyTable,
  memberSessionsTable,
  membersTable,
  orderReturnsTable,
  ordersTable,
  pharmaceuticalCompaniesTable,
  pharmacyInventoryTable,
  pharmacyProductInterestTable,
  pharmacyProductRegistrationRequestsTable,
  productsTable,
  supplierOfferPhotosTable,
  supplierOffersTable,
  suppliersTable,
];
