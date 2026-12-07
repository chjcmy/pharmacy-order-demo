import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

export class AddSupplierOfferPriceHistory1796299074797 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(new Table({
      name: "supplier_offer_price_history",
      columns: [
        {
          name: "id",
          type: "bigint",
          isPrimary: true,
          isGenerated: true,
          generationStrategy: "identity",
          generatedIdentity: "ALWAYS",
        },
        { name: "offer_id", type: "text" },
        { name: "previous_price_krw", type: "integer", isNullable: true },
        { name: "new_price_krw", type: "integer" },
        { name: "changed_at", type: "timestamptz" },
      ],
      foreignKeys: [{
        name: "supplier_offer_price_history_offer_id_fkey",
        columnNames: ["offer_id"],
        referencedTableName: "supplier_offers",
        referencedColumnNames: ["id"],
      }],
      checks: [
        { name: "supplier_offer_price_history_previous_price_check", expression: "previous_price_krw > 0" },
        { name: "supplier_offer_price_history_new_price_check", expression: "new_price_krw > 0" },
        {
          name: "supplier_offer_price_history_changed_price_check",
          expression: "previous_price_krw IS DISTINCT FROM new_price_krw",
        },
      ],
      indices: [{
        name: "supplier_offer_price_history_offer_changed_idx",
        columnNames: ["offer_id", "changed_at"],
      }],
    }));
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable("supplier_offer_price_history");
  }
}
