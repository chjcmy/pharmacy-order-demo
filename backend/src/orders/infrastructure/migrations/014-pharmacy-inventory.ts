import type { Migration } from "../../../database/migrate";

export const pharmacyInventoryMigration: Migration = {
  id: "014-pharmacy-inventory",
  sql: `
    ALTER TABLE orders ADD COLUMN pharmacy_member_id uuid REFERENCES members(id);
    CREATE TABLE pharmacy_inventory (
      member_id uuid NOT NULL REFERENCES members(id),
      product_id bigint NOT NULL REFERENCES products(id),
      stock integer NOT NULL CHECK (stock >= 0),
      PRIMARY KEY (member_id, product_id)
    );
  `,
};
