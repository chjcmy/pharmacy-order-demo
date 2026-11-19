import type { Migration } from "../../../database/migrate";

export const memberPharmacyAddressMigration: Migration = {
  id: "006-member-pharmacy-address",
  sql: "ALTER TABLE members ADD COLUMN IF NOT EXISTS pharmacy_address text",
};
