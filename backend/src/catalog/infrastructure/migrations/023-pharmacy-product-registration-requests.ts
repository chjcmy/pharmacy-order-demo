import type { Migration } from "../../../database/migrate";

export const pharmacyProductRegistrationRequestsMigration: Migration = {
  id: "023-pharmacy-product-registration-requests",
  sql: `
    CREATE TABLE pharmacy_product_registration_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      item_code text NOT NULL REFERENCES drug_products(item_code),
      pharmacy_member_id uuid NOT NULL REFERENCES members(id),
      requested_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `,
};
