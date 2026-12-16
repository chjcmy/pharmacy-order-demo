import type { TableOptions } from "typeorm";

export const pharmacyProductRegistrationRequestsTable: TableOptions = {
  name: "pharmacy_product_registration_requests",
  columns: [
    { name: "id", type: "uuid", isPrimary: true, primaryKeyConstraintName: "pharmacy_product_registration_requests_pkey", default: "gen_random_uuid()" },
    { name: "item_code", type: "text" },
    { name: "pharmacy_member_id", type: "uuid" },
    { name: "requested_at", type: "timestamp with time zone", default: "CURRENT_TIMESTAMP" },
  ],
  foreignKeys: [
    { name: "pharmacy_product_registration_requests_item_code_fkey", columnNames: ["item_code"], referencedTableName: "drug_products", referencedColumnNames: ["item_code"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
    { name: "pharmacy_product_registration_requests_pharmacy_member_id_fkey", columnNames: ["pharmacy_member_id"], referencedTableName: "members", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
