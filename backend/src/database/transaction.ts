import type { DataSource, QueryRunner } from "typeorm";

export function inTransaction<T>(db: DataSource, run: (client: QueryRunner) => Promise<T>): Promise<T> {
  return db.transaction((manager) => run(manager.queryRunner!));
}
