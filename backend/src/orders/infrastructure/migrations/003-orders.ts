import type { Migration } from "../../../database/migrate";

export const ordersMigration: Migration = {
  id: "003-orders",
  sql: `
    CREATE TABLE IF NOT EXISTS orders (
      id text PRIMARY KEY,
      "requestKey" text UNIQUE NOT NULL,
      fingerprint text NOT NULL,
      document jsonb NOT NULL,
      sequence bigint GENERATED ALWAYS AS IDENTITY
    );
    ALTER TABLE orders ADD COLUMN offer_id text;
    UPDATE orders SET offer_id = document->>'itemId';
    ALTER TABLE orders ALTER COLUMN offer_id SET NOT NULL;
    ALTER TABLE orders ADD CONSTRAINT orders_offer_fkey
      FOREIGN KEY (offer_id) REFERENCES supplier_offers(id);
  `,
};
