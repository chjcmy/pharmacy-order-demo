import type { Migration } from "../../../database/migrate";

export const supplierOfferSalesPauseMigration: Migration = {
  id: "017-supplier-offer-sales-pause",
  sql: "ALTER TABLE supplier_offers ADD COLUMN sales_paused boolean NOT NULL DEFAULT false",
};
