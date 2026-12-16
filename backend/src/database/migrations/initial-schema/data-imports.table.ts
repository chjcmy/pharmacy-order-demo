import type { TableOptions } from "typeorm";

export const dataImportsTable: TableOptions = {
  name: "data_imports",
  columns: [
    { name: "name", type: "text", isPrimary: true, primaryKeyConstraintName: "data_imports_pkey" },
  ],
};
