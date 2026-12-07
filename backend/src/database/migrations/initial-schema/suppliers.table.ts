import type { TableOptions } from "typeorm";

export const suppliersTable: TableOptions = {
  name: "suppliers",
  columns: [
    { name: "id", type: "bigint", isPrimary: true, primaryKeyConstraintName: "suppliers_pkey", isGenerated: true, generationStrategy: "identity", generatedIdentity: "ALWAYS" },
    { name: "name", type: "text" },
    { name: "pharmaceutical_company_id", type: "bigint", isNullable: true },
  ],
  uniques: [
    { name: "suppliers_name_key", columnNames: ["name"] },
    { name: "suppliers_pharmaceutical_company_id_key", columnNames: ["pharmaceutical_company_id"] },
  ],
  foreignKeys: [
    { name: "suppliers_pharmaceutical_company_id_fkey", columnNames: ["pharmaceutical_company_id"], referencedTableName: "pharmaceutical_companies", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
