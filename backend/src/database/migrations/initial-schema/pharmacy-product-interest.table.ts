import type { TableOptions } from "typeorm";

export const pharmacyProductInterestTable: TableOptions = {
  name: "pharmacy_product_interest",
  columns: [
    { name: "item_code", type: "text", isPrimary: true, primaryKeyConstraintName: "pharmacy_product_interest_pkey" },
    { name: "pharmacy_member_id", type: "uuid", isPrimary: true, primaryKeyConstraintName: "pharmacy_product_interest_pkey" },
    { name: "selected_on", type: "date", isPrimary: true, primaryKeyConstraintName: "pharmacy_product_interest_pkey", default: "((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul'::text))::date" },
    { name: "first_selected_at", type: "timestamp with time zone", default: "CURRENT_TIMESTAMP" },
  ],
  indices: [
    { name: "pharmacy_product_interest_period_idx", columnNames: ["selected_on","item_code","pharmacy_member_id"] },
  ],
  foreignKeys: [
    { name: "pharmacy_product_interest_item_code_fkey", columnNames: ["item_code"], referencedTableName: "drug_products", referencedColumnNames: ["item_code"], onDelete: "CASCADE", onUpdate: "NO ACTION" },
    { name: "pharmacy_product_interest_pharmacy_member_id_fkey", columnNames: ["pharmacy_member_id"], referencedTableName: "members", referencedColumnNames: ["id"], onDelete: "CASCADE", onUpdate: "NO ACTION" },
  ],
};
