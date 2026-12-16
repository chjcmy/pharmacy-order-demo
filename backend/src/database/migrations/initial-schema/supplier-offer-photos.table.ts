import type { TableOptions } from "typeorm";

export const supplierOfferPhotosTable: TableOptions = {
  name: "supplier_offer_photos",
  columns: [
    { name: "offer_id", type: "text", isPrimary: true, primaryKeyConstraintName: "supplier_offer_photos_pkey" },
    { name: "version", type: "uuid" },
    { name: "content_type", type: "text" },
    { name: "contents", type: "bytea", isNullable: true },
    { name: "object_key", type: "text", isNullable: true },
  ],
  uniques: [
    { name: "supplier_offer_photos_object_key_key", columnNames: ["object_key"] },
  ],
  checks: [
    { name: "supplier_offer_photo_storage", expression: "((contents IS NULL) <> (object_key IS NULL))" },
    { name: "supplier_offer_photos_content_type_check", expression: "(content_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))" },
    { name: "supplier_offer_photos_contents_check", expression: "((octet_length(contents) >= 1) AND (octet_length(contents) <= 2097152))" },
  ],
  foreignKeys: [
    { name: "supplier_offer_photos_offer_id_fkey", columnNames: ["offer_id"], referencedTableName: "supplier_offers", referencedColumnNames: ["id"], onDelete: "CASCADE", onUpdate: "NO ACTION" },
  ],
};
