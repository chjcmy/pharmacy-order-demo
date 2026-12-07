import type { TableOptions } from "typeorm";

export const membersTable: TableOptions = {
  name: "members",
  columns: [
    { name: "id", type: "uuid", isPrimary: true, primaryKeyConstraintName: "members_pkey" },
    { name: "email", type: "text" },
    { name: "pharmacy_name", type: "text", isNullable: true },
    { name: "password_hash", type: "text" },
    { name: "created_at", type: "timestamp with time zone", default: "now()" },
    { name: "pharmacy_address", type: "text", isNullable: true },
    { name: "pharmaceutical_company_id", type: "bigint", isNullable: true },
    { name: "is_admin", type: "boolean", default: "false" },
    { name: "business_document_key", type: "text", isNullable: true },
    { name: "pharmacy_latitude", type: "double precision", isNullable: true },
    { name: "pharmacy_longitude", type: "double precision", isNullable: true },
  ],
  uniques: [
    { name: "members_business_document_key_key", columnNames: ["business_document_key"] },
    { name: "members_email_key", columnNames: ["email"] },
  ],
  checks: [
    { name: "members_organization_check", expression: "((is_admin AND (pharmacy_name IS NULL) AND (pharmacy_address IS NULL) AND (pharmaceutical_company_id IS NULL)) OR ((NOT is_admin) AND (((pharmacy_name IS NOT NULL) AND (pharmaceutical_company_id IS NULL)) OR ((pharmacy_name IS NULL) AND (pharmacy_address IS NULL) AND (pharmaceutical_company_id IS NOT NULL)))))" },
    { name: "members_pharmacy_coordinates_check", expression: "(((pharmacy_latitude IS NULL) AND (pharmacy_longitude IS NULL)) OR ((pharmacy_name IS NOT NULL) AND (pharmacy_latitude IS NOT NULL) AND (pharmacy_longitude IS NOT NULL) AND ((pharmacy_latitude >= ('-90'::integer)::double precision) AND (pharmacy_latitude <= (90)::double precision)) AND ((pharmacy_longitude >= ('-180'::integer)::double precision) AND (pharmacy_longitude <= (180)::double precision))))" },
  ],
  foreignKeys: [
    { name: "members_pharmaceutical_company_id_fkey", columnNames: ["pharmaceutical_company_id"], referencedTableName: "pharmaceutical_companies", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
