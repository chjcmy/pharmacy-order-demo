import type { Migration } from "../../../database/migrate";

export const pharmaceuticalCompaniesMigration: Migration = {
  id: "009-pharmaceutical-companies",
  sql: `
    CREATE TABLE pharmaceutical_companies (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name text NOT NULL UNIQUE CHECK (name <> '' AND name = btrim(name))
    );

    ALTER TABLE drug_products ADD COLUMN pharmaceutical_company_id bigint
      REFERENCES pharmaceutical_companies(id);
    ALTER TABLE suppliers ADD COLUMN pharmaceutical_company_id bigint
      UNIQUE REFERENCES pharmaceutical_companies(id);

    INSERT INTO pharmaceutical_companies (name)
      SELECT DISTINCT btrim(company_name)
      FROM drug_products
      WHERE btrim(company_name) <> '';

    UPDATE drug_products AS product
    SET pharmaceutical_company_id = company.id
    FROM pharmaceutical_companies AS company
    WHERE company.name = btrim(product.company_name);

    CREATE INDEX drug_products_pharmaceutical_company_idx
      ON drug_products (pharmaceutical_company_id);
  `,
};
