import type { TableOptions } from "typeorm";

export const pharmaceuticalCompaniesTable: TableOptions = {
  name: "pharmaceutical_companies",
  columns: [
    { name: "id", type: "bigint", isPrimary: true, primaryKeyConstraintName: "pharmaceutical_companies_pkey", isGenerated: true, generationStrategy: "identity", generatedIdentity: "ALWAYS" },
    { name: "name", type: "text" },
  ],
  uniques: [
    { name: "pharmaceutical_companies_name_key", columnNames: ["name"] },
  ],
  checks: [
    { name: "pharmaceutical_companies_name_check", expression: "((name <> ''::text) AND (name = btrim(name)))" },
  ],
};
