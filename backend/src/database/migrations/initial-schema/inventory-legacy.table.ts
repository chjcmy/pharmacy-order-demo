import type { TableOptions } from "typeorm";

export const inventoryLegacyTable: TableOptions = {
  name: "inventory_legacy",
  columns: [
    { name: "id", type: "text", isPrimary: true, primaryKeyConstraintName: "inventory_pkey" },
    { name: "name", type: "text" },
    { name: "specification", type: "text" },
    { name: "supplier", type: "text" },
    { name: "stock", type: "integer" },
    { name: "updatedAt", type: "text" },
  ],
  checks: [
    { name: "inventory_stock_check", expression: "(stock >= 0)" },
  ],
};
