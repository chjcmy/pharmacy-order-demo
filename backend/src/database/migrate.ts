import { MigrationExecutor, type DataSource } from "typeorm";
import { inTransaction } from "./transaction";

export async function migrate(db: DataSource): Promise<void> {
  await inTransaction(db, async (runner) => {
    await runner.query("SELECT pg_advisory_xact_lock(414001)");
    if (await runner.hasTable("public.schema_migrations")) {
      throw new Error("이전 마이그레이션 이력이 있는 DB입니다. TypeORM으로 초기화한 DB를 POSTGRES_DB에 지정해 주세요.");
    }
    const executor = new MigrationExecutor(db, runner);
    executor.transaction = "all";
    await executor.executePendingMigrations();
  });
}
