import { Table, type MigrationInterface, type QueryRunner } from "typeorm";

const tableName = "supplier_offer_stock_units";
const primaryKey = "supplier_offer_stock_units_pkey";

export class AddSupplierOfferStockUnits1796601600000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(new Table({
      name: tableName,
      columns: [
        { name: "offer_id", type: "text", isPrimary: true, primaryKeyConstraintName: primaryKey },
        {
          name: "unit_id",
          type: "bigint",
          isPrimary: true,
          isGenerated: true,
          generationStrategy: "identity",
          generatedIdentity: "ALWAYS",
          primaryKeyConstraintName: primaryKey,
        },
        { name: "reserved_by_payment_id", type: "uuid", isNullable: true },
      ],
      foreignKeys: [
        {
          name: "supplier_offer_stock_units_offer_id_fkey",
          columnNames: ["offer_id"],
          referencedTableName: "supplier_offers",
          referencedColumnNames: ["id"],
        },
        {
          name: "supplier_offer_stock_units_reserved_by_payment_id_fkey",
          columnNames: ["reserved_by_payment_id"],
          referencedTableName: "order_payments",
          referencedColumnNames: ["id"],
        },
      ],
      indices: [
        {
          name: "supplier_offer_stock_units_available_idx",
          columnNames: ["offer_id", "unit_id"],
          where: "reserved_by_payment_id IS NULL",
        },
        {
          name: "supplier_offer_stock_units_payment_idx",
          columnNames: ["reserved_by_payment_id"],
          where: "reserved_by_payment_id IS NOT NULL",
        },
      ],
    }));
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable(tableName);
  }
}
