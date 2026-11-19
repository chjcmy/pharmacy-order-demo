import type { Migration } from "../../../database/migrate";

export const adminMembersMigration: Migration = {
  id: "012-admin-members",
  sql: `
    ALTER TABLE members ADD COLUMN is_admin boolean NOT NULL DEFAULT false;
    ALTER TABLE members DROP CONSTRAINT members_organization_check;
    ALTER TABLE members ADD CONSTRAINT members_organization_check CHECK (
      (is_admin AND pharmacy_name IS NULL AND pharmacy_address IS NULL AND pharmaceutical_company_id IS NULL)
      OR (NOT is_admin AND (
        (pharmacy_name IS NOT NULL AND pharmaceutical_company_id IS NULL)
        OR (pharmacy_name IS NULL AND pharmacy_address IS NULL AND pharmaceutical_company_id IS NOT NULL)
      ))
    );
  `,
};
