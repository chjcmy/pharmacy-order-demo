import "reflect-metadata";
import { SQSClient } from "@aws-sdk/client-sqs";
import { createDataSource } from "../database/data-source";
import { PostgresInventoryRepository } from "../inventory/shared/persistence/postgres-inventory.repository";
import { RedisConnection } from "../redis/redis-connection";
import { runInventoryWorker } from "./inventory-worker";
import { inventoryQueueUrl } from "./stock-refresh-queue";

async function main() {
  const queueUrl = inventoryQueueUrl();
  if (!queueUrl) throw new Error("INVENTORY_STOCK_QUEUE_URL is required.");
  const redis = new RedisConnection();
  if (!redis.client) throw new Error("REDIS_URL is required.");

  const db = createDataSource();
  const sqs = new SQSClient({});
  const stop = new AbortController();
  process.once("SIGINT", () => stop.abort());
  process.once("SIGTERM", () => stop.abort());

  try {
    await db.initialize();
    await redis.client.connect();
    await runInventoryWorker(sqs, queueUrl, new PostgresInventoryRepository(db), redis.client, stop.signal);
  } finally {
    sqs.destroy();
    redis.onModuleDestroy();
    if (db.isInitialized) await db.destroy();
  }
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
