import { TableColumn, type MigrationInterface, type QueryRunner } from "typeorm";

export class AddSupplierOfferPriceChangedAt1796299625746 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.addColumn("supplier_offers", new TableColumn({
      name: "price_changed_at",
      type: "timestamptz",
      isNullable: true,
    }));
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropColumn("supplier_offers", "price_changed_at");
  }
}
