import { appMigrations } from "../app-migrations";
import { migrate } from "../database/migrate";
import { createPostgresPool } from "../database/postgres-pool";

async function main() {
  const pool = createPostgresPool();
  try {
    await migrate(pool, appMigrations);
    console.log("데이터베이스 마이그레이션 완료");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
