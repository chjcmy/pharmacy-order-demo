import type { TableOptions } from "typeorm";

export const inventoryChangesTable: TableOptions = {
  name: "inventory_changes",
  columns: [
    { name: "id", type: "text", isPrimary: true, primaryKeyConstraintName: "inventory_changes_pkey" },
    { name: "itemId", type: "text" },
    { name: "beforeStock", type: "integer" },
    { name: "afterStock", type: "integer" },
    { name: "reason", type: "text" },
    { name: "at", type: "text" },
  ],
  foreignKeys: [
    { name: "inventory_changes_offer_fkey", columnNames: ["itemId"], referencedTableName: "supplier_offers", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
