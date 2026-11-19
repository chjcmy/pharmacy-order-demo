import type { Migration } from "../../../database/migrate";

export const drugProductsMigration: Migration = {
  id: "007-drug-products",
  sql: `
    CREATE TABLE drug_products (
      item_code text PRIMARY KEY,
      item_name text NOT NULL,
      company_name text,
      drug_category text,
      package_unit text,
      main_ingredient text,
      storage_method text,
      appearance text,
      permit_date date
    );
  `,
};
