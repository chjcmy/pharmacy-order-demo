import type { TableOptions } from "typeorm";

export const pharmacyInventoryTable: TableOptions = {
  name: "pharmacy_inventory",
  columns: [
    { name: "member_id", type: "uuid", isPrimary: true, primaryKeyConstraintName: "pharmacy_inventory_pkey" },
    { name: "product_id", type: "bigint", isPrimary: true, primaryKeyConstraintName: "pharmacy_inventory_pkey" },
    { name: "stock", type: "integer" },
  ],
  checks: [
    { name: "pharmacy_inventory_stock_check", expression: "(stock >= 0)" },
  ],
  foreignKeys: [
    { name: "pharmacy_inventory_member_id_fkey", columnNames: ["member_id"], referencedTableName: "members", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
    { name: "pharmacy_inventory_product_id_fkey", columnNames: ["product_id"], referencedTableName: "products", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
