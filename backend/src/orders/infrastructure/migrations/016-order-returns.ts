import type { Migration } from "../../../database/migrate";

export const orderReturnsMigration: Migration = {
  id: "016-order-returns",
  sql: `
    CREATE TABLE order_returns (
      id uuid PRIMARY KEY,
      order_id text NOT NULL REFERENCES orders(id),
      request_key uuid NOT NULL,
      quantity integer NOT NULL CHECK (quantity > 0),
      reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 1 AND 500),
      requested_at timestamptz NOT NULL DEFAULT now(),
      carrier text,
      pickup_date date,
      pickup_reference text,
      picked_up_at timestamptz,
      UNIQUE (order_id, request_key),
      CHECK ((carrier IS NULL) = (pickup_date IS NULL)),
      CHECK (picked_up_at IS NULL OR carrier IS NOT NULL)
    );
  `,
};
