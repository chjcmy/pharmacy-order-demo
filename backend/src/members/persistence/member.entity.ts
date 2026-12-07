import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity("members")
export class MemberEntity {
  @PrimaryColumn("uuid")
  id!: string;

  @Column("text", { unique: true })
  email!: string;

  @Column("text", { name: "pharmacy_name", nullable: true })
  pharmacyName!: string | null;

  @Column("text", { name: "pharmacy_address", nullable: true })
  pharmacyAddress!: string | null;

  @Column("text", { name: "password_hash" })
  passwordHash!: string;

  @Column("timestamptz", { name: "created_at", default: () => "now()" })
  createdAt!: Date;

  @Column("bigint", { name: "pharmaceutical_company_id", nullable: true })
  pharmaceuticalCompanyId!: string | null;

  @Column("boolean", { name: "is_admin", default: false })
  isAdmin!: boolean;

  @Column("text", { name: "business_document_key", unique: true, nullable: true })
  businessDocumentKey!: string | null;

  @Column("double precision", { name: "pharmacy_latitude", nullable: true })
  pharmacyLatitude!: number | null;

  @Column("double precision", { name: "pharmacy_longitude", nullable: true })
  pharmacyLongitude!: number | null;
}
