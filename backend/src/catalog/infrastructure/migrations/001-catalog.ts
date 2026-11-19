import type { Migration } from "../../../database/migrate";

export const catalogMigration: Migration = {
  id: "001-catalog",
  sql: `
    CREATE TABLE products (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name text NOT NULL,
      specification text NOT NULL,
      UNIQUE (name, specification)
    );

    CREATE TABLE suppliers (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name text NOT NULL UNIQUE
    );
  `,
};
