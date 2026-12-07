import type { TableOptions } from "typeorm";

export const productsTable: TableOptions = {
  name: "products",
  columns: [
    { name: "id", type: "bigint", isPrimary: true, primaryKeyConstraintName: "products_pkey", isGenerated: true, generationStrategy: "identity", generatedIdentity: "ALWAYS" },
    { name: "name", type: "text" },
    { name: "specification", type: "text" },
    { name: "drug_item_code", type: "text", isNullable: true },
  ],
  uniques: [
    { name: "products_name_specification_key", columnNames: ["name","specification"] },
  ],
  indices: [
    { name: "products_drug_item_code_idx", columnNames: ["drug_item_code"] },
  ],
  foreignKeys: [
    { name: "products_drug_item_code_fkey", columnNames: ["drug_item_code"], referencedTableName: "drug_products", referencedColumnNames: ["item_code"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
