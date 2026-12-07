import type { TableOptions } from "typeorm";

export const drugProductsTable: TableOptions = {
  name: "drug_products",
  columns: [
    { name: "item_code", type: "text", isPrimary: true, primaryKeyConstraintName: "drug_products_pkey" },
    { name: "item_name", type: "text" },
    { name: "company_name", type: "text", isNullable: true },
    { name: "drug_category", type: "text", isNullable: true },
    { name: "package_unit", type: "text", isNullable: true },
    { name: "main_ingredient", type: "text", isNullable: true },
    { name: "storage_method", type: "text", isNullable: true },
    { name: "appearance", type: "text", isNullable: true },
    { name: "permit_date", type: "date", isNullable: true },
    { name: "pharmaceutical_company_id", type: "bigint", isNullable: true },
  ],
  indices: [
    { name: "drug_products_pharmaceutical_company_idx", columnNames: ["pharmaceutical_company_id"] },
  ],
  foreignKeys: [
    { name: "drug_products_pharmaceutical_company_id_fkey", columnNames: ["pharmaceutical_company_id"], referencedTableName: "pharmaceutical_companies", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
