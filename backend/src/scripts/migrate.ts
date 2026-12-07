import { migrate } from "../database/migrate";
import { createDataSource } from "../database/data-source";

async function main() {
  const db = await createDataSource().initialize();
  try {
    await migrate(db);
    console.log("데이터베이스 마이그레이션 완료");
  } finally {
    await db.destroy();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
