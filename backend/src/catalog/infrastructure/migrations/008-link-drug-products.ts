import type { Migration } from "../../../database/migrate";

export const linkDrugProductsMigration: Migration = {
  id: "008-link-drug-products",
  sql: `
    ALTER TABLE products ADD COLUMN drug_item_code text REFERENCES drug_products(item_code);
    CREATE INDEX products_drug_item_code_idx ON products (drug_item_code);
  `,
};
