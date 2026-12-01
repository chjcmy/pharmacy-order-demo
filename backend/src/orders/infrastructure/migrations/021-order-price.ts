import type { Migration } from "../../../database/migrate";

export const orderPriceMigration: Migration = {
  id: "021-order-price",
  sql: `
    ALTER TABLE orders
      ADD COLUMN unit_price_krw integer GENERATED ALWAYS AS ((document->>'unitPriceKrw')::integer) STORED,
      ADD COLUMN total_amount_krw bigint GENERATED ALWAYS AS ((document->>'totalAmountKrw')::bigint) STORED,
      ADD CONSTRAINT orders_price_snapshot CHECK (
        (unit_price_krw IS NULL AND total_amount_krw IS NULL) OR
        (unit_price_krw IS NOT NULL AND total_amount_krw IS NOT NULL AND unit_price_krw > 0
         AND document->>'quantity' IS NOT NULL
         AND total_amount_krw = unit_price_krw::bigint * (document->>'quantity')::integer)
      );
  `,
};
