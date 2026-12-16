import { randomUUID } from "node:crypto";
import { migrate } from "../database/migrate";
import { createDataSource } from "../database/data-source";
import { query } from "../database/query";
import { S3OfferPhotoStore } from "../inventory/company-offers/integrations/s3-offer-photo-store";

async function main() {
  const db = await createDataSource().initialize();
  const photos = new S3OfferPhotoStore();
  let migrated = 0;
  try {
    await migrate(db);
    for (;;) {
      const { rows: [photo] } = await query<{
        offer_id: string; version: string; content_type: string; contents: Buffer;
      }>(db, `
        SELECT offer_id, version, content_type, contents FROM supplier_offer_photos
        WHERE object_key IS NULL ORDER BY offer_id LIMIT 1
      `);
      if (!photo) break;
      const key = photos.key(randomUUID());
      await photos.put(key, photo.content_type, photo.contents);
      const result = await query(db, `
        UPDATE supplier_offer_photos SET object_key = $3, contents = NULL
        WHERE offer_id = $1 AND version = $2 AND object_key IS NULL
      `, [photo.offer_id, photo.version, key]);
      if (result.rowCount) migrated++;
      else await photos.remove(key);
    }
    console.log(`판매 품목 사진 ${migrated}개를 S3로 이전했습니다.`);
  } finally {
    photos.onModuleDestroy();
    await db.destroy();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
