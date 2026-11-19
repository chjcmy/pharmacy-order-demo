import type { Migration } from "../../../database/migrate";

export const memberPharmacyCoordinatesMigration: Migration = {
  id: "015-member-pharmacy-coordinates",
  sql: `
    ALTER TABLE members
      ADD COLUMN pharmacy_latitude double precision,
      ADD COLUMN pharmacy_longitude double precision;
    ALTER TABLE members ADD CONSTRAINT members_pharmacy_coordinates_check CHECK (
      (pharmacy_latitude IS NULL AND pharmacy_longitude IS NULL)
      OR (
        pharmacy_name IS NOT NULL
        AND pharmacy_latitude IS NOT NULL AND pharmacy_longitude IS NOT NULL
        AND pharmacy_latitude BETWEEN -90 AND 90
        AND pharmacy_longitude BETWEEN -180 AND 180
      )
    );
  `,
};
