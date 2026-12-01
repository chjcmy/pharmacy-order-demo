import type { Migration } from "../../../database/migrate";

export const supplierOfferPriceMigration: Migration = {
  id: "020-supplier-offer-price",
  sql: `ALTER TABLE supplier_offers ADD COLUMN unit_price_krw integer CHECK (unit_price_krw > 0);`,
};
