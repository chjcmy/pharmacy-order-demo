import type { Migration } from "../../../database/migrate";

export const supplierOfferPhotoObjectKeyMigration: Migration = {
  id: "019-supplier-offer-photo-object-key",
  sql: `
    ALTER TABLE supplier_offer_photos
      ALTER COLUMN contents DROP NOT NULL,
      ADD COLUMN object_key text UNIQUE,
      ADD CONSTRAINT supplier_offer_photo_storage CHECK ((contents IS NULL) <> (object_key IS NULL));
  `,
};
