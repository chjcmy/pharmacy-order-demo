import { appMigrations } from "../app-migrations";
import { saveDrugProducts } from "../catalog/infrastructure/drug-products.repository";
import { MfdsProductClient } from "../catalog/infrastructure/mfds-product.client";
import { migrate } from "../database/migrate";
import { createPostgresPool } from "../database/postgres-pool";

async function main() {
  const itemName = process.argv.slice(2).join(" ").trim();
  if (!itemName || itemName.length > 100) {
    throw new Error("조회할 품목명을 1~100자로 입력하세요. 예: npm run db:import-drugs -- 타이레놀");
  }

  const source = new MfdsProductClient();
  const numOfRows = 100;
  const products: Awaited<ReturnType<MfdsProductClient["search"]>>["items"] = [];
  let pageNo = 1;
  for (;;) {
    const page = await source.search({ itemName, pageNo, numOfRows });
    products.push(...page.items);
    if (page.items.length === 0 || page.pageNo * page.numOfRows >= page.totalCount) break;
    if (page.pageNo !== pageNo) throw new Error("식약처 응답의 페이지 번호가 일치하지 않습니다.");
    pageNo++;
  }

  const pool = createPostgresPool();
  try {
    await migrate(pool, appMigrations);
    const saved = await saveDrugProducts(pool, products);
    console.log(`식약처 조회 ${products.length}건, 품목코드 기준 저장 ${saved}건`);
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "의약품을 저장하지 못했습니다.");
  process.exitCode = 1;
});
