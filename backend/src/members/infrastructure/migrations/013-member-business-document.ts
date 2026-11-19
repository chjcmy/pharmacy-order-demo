import type { Migration } from "../../../database/migrate";

export const memberBusinessDocumentMigration: Migration = {
  id: "013-member-business-document",
  sql: `ALTER TABLE members ADD COLUMN business_document_key text UNIQUE;`,
};
