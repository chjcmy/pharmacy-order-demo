import type { Migration } from "../../../database/migrate";

export const companyMembersMigration: Migration = {
  id: "011-company-members",
  sql: `
    ALTER TABLE members ALTER COLUMN pharmacy_name DROP NOT NULL;
    ALTER TABLE members ADD COLUMN pharmaceutical_company_id bigint REFERENCES pharmaceutical_companies(id);
    ALTER TABLE members ADD CONSTRAINT members_organization_check CHECK (
      (pharmacy_name IS NOT NULL AND pharmaceutical_company_id IS NULL)
      OR (pharmacy_name IS NULL AND pharmacy_address IS NULL AND pharmaceutical_company_id IS NOT NULL)
    );
  `,
};
