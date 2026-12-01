import type { Migration } from "../../../database/migrate";

export const pharmacyProductInterestMigration: Migration = {
  id: "022-pharmacy-product-interest",
  sql: `
    CREATE TABLE pharmacy_product_interest (
      item_code text NOT NULL REFERENCES drug_products(item_code) ON DELETE CASCADE,
      pharmacy_member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      selected_on date NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date),
      first_selected_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (item_code, pharmacy_member_id, selected_on)
    );

    CREATE INDEX pharmacy_product_interest_period_idx
      ON pharmacy_product_interest (selected_on, item_code, pharmacy_member_id);
  `,
};
