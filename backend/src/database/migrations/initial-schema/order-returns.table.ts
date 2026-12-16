import type { TableOptions } from "typeorm";

export const orderReturnsTable: TableOptions = {
  name: "order_returns",
  columns: [
    { name: "id", type: "uuid", isPrimary: true, primaryKeyConstraintName: "order_returns_pkey" },
    { name: "order_id", type: "text" },
    { name: "request_key", type: "uuid" },
    { name: "quantity", type: "integer" },
    { name: "reason", type: "text" },
    { name: "requested_at", type: "timestamp with time zone", default: "now()" },
    { name: "carrier", type: "text", isNullable: true },
    { name: "pickup_date", type: "date", isNullable: true },
    { name: "pickup_reference", type: "text", isNullable: true },
    { name: "picked_up_at", type: "timestamp with time zone", isNullable: true },
  ],
  uniques: [
    { name: "order_returns_order_id_request_key_key", columnNames: ["order_id","request_key"] },
  ],
  checks: [
    { name: "order_returns_check", expression: "((carrier IS NULL) = (pickup_date IS NULL))" },
    { name: "order_returns_check1", expression: "((picked_up_at IS NULL) OR (carrier IS NOT NULL))" },
    { name: "order_returns_quantity_check", expression: "(quantity > 0)" },
    { name: "order_returns_reason_check", expression: "((char_length(TRIM(BOTH FROM reason)) >= 1) AND (char_length(TRIM(BOTH FROM reason)) <= 500))" },
  ],
  foreignKeys: [
    { name: "order_returns_order_id_fkey", columnNames: ["order_id"], referencedTableName: "orders", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
