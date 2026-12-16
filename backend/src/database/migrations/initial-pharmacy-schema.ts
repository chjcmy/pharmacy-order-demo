import { Table, TableForeignKey, type MigrationInterface, type QueryRunner } from "typeorm";
import { initialSchema } from "./initial-schema";

export class InitialPharmacySchema1796256000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // TypeORM stores the expressions for PostgreSQL generated columns here.
    await runner.createTable(new Table({
      name: "typeorm_metadata",
      columns: [
        { name: "type", type: "varchar" },
        { name: "database", type: "varchar", isNullable: true },
        { name: "schema", type: "varchar", isNullable: true },
        { name: "table", type: "varchar", isNullable: true },
        { name: "name", type: "varchar", isNullable: true },
        { name: "value", type: "text", isNullable: true },
      ],
    }), true);
    for (const definition of initialSchema) {
      await runner.createTable(new Table(definition), false, false);
    }
    for (const { name, foreignKeys } of initialSchema) {
      for (const foreignKey of foreignKeys ?? []) {
        await runner.createForeignKey(name, new TableForeignKey(foreignKey));
      }
    }
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const { name, foreignKeys } of initialSchema) {
      for (const foreignKey of foreignKeys ?? []) {
        await runner.dropForeignKey(name, new TableForeignKey(foreignKey));
      }
    }
    for (const { name } of [...initialSchema].reverse()) {
      await runner.dropTable(name);
    }
  }
}
