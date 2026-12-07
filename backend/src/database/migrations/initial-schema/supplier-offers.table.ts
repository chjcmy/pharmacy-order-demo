import type { TableOptions } from "typeorm";

export const supplierOffersTable: TableOptions = {
  name: "supplier_offers",
  columns: [
    { name: "id", type: "text", isPrimary: true, primaryKeyConstraintName: "supplier_offers_pkey" },
    { name: "product_id", type: "bigint" },
    { name: "supplier_id", type: "bigint" },
    { name: "stock", type: "integer" },
    { name: "updated_at", type: "text" },
    { name: "sales_paused", type: "boolean", default: "false" },
    { name: "unit_price_krw", type: "integer", isNullable: true },
  ],
  uniques: [
    { name: "supplier_offers_product_id_supplier_id_key", columnNames: ["product_id","supplier_id"] },
  ],
  checks: [
    { name: "supplier_offers_stock_check", expression: "(stock >= 0)" },
    { name: "supplier_offers_unit_price_krw_check", expression: "(unit_price_krw > 0)" },
  ],
  foreignKeys: [
    { name: "supplier_offers_product_id_fkey", columnNames: ["product_id"], referencedTableName: "products", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
    { name: "supplier_offers_supplier_id_fkey", columnNames: ["supplier_id"], referencedTableName: "suppliers", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
