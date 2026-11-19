import type { Migration } from "../database/migrate";

export const importMigration: Migration = {
  id: "005-legacy-import-history",
  sql: "CREATE TABLE IF NOT EXISTS data_imports (name text PRIMARY KEY)",
};
