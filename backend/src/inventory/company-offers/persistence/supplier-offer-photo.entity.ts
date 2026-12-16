import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity("supplier_offer_photos")
export class SupplierOfferPhotoEntity {
  @PrimaryColumn("text", { name: "offer_id" })
  offerId!: string;

  @Column("uuid")
  version!: string;

  @Column("text", { name: "content_type" })
  contentType!: string;

  @Column("text", { name: "object_key", nullable: true })
  objectKey!: string | null;

  @Column("bytea", { nullable: true })
  contents!: Buffer | null;
}
