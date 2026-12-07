import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity("drug_products")
export class DrugProductEntity {
  @PrimaryColumn({ name: "item_code", type: "text" })
  itemCode!: string;

  @Column({ name: "item_name", type: "text" })
  itemName!: string;

  @Column({ name: "company_name", type: "text", nullable: true })
  companyName!: string | null;

  @Column({ name: "drug_category", type: "text", nullable: true })
  drugCategory!: string | null;

  @Column({ name: "package_unit", type: "text", nullable: true })
  packageUnit!: string | null;

  @Column({ name: "main_ingredient", type: "text", nullable: true })
  mainIngredient!: string | null;

  @Column({ name: "storage_method", type: "text", nullable: true })
  storageMethod!: string | null;

  @Column({ type: "text", nullable: true })
  appearance!: string | null;

  @Column({ name: "permit_date", type: "date", nullable: true })
  permitDate!: string | null;

  @Column({ name: "pharmaceutical_company_id", type: "bigint", nullable: true })
  pharmaceuticalCompanyId!: string | null;
}
