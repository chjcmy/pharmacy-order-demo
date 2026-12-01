import type { Migration } from "../../../database/migrate";

export const supplierOfferPhotosMigration: Migration = {
  id: "018-supplier-offer-photos",
  sql: `
    CREATE TABLE supplier_offer_photos (
      offer_id text PRIMARY KEY REFERENCES supplier_offers(id) ON DELETE CASCADE,
      version uuid NOT NULL,
      content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
      contents bytea NOT NULL CHECK (octet_length(contents) BETWEEN 1 AND 2097152)
    );
  `,
};
