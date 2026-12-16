import { DeleteMessageCommand, ReceiveMessageCommand, type SQSClient } from "@aws-sdk/client-sqs";
import { Logger } from "@nestjs/common";
import { setTimeout as delay } from "node:timers/promises";
import { offerStockCacheKey } from "../inventory/shared/application/stock-cache-key";
import type { PostgresInventoryRepository } from "../inventory/shared/persistence/postgres-inventory.repository";
import type { RedisConnection } from "../redis/redis-connection";
import { stockRefreshMessage } from "./stock-refresh-queue";

const logger = new Logger("InventoryWorker");

export async function runInventoryWorker(
  sqs: SQSClient,
  queueUrl: string,
  inventory: Pick<PostgresInventoryRepository, "countAvailableStockUnits">,
  redis: Pick<NonNullable<RedisConnection["client"]>, "set">,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    try {
      const { Messages } = await sqs.send(new ReceiveMessageCommand({
        QueueUrl: queueUrl,
        MaxNumberOfMessages: 1,
        WaitTimeSeconds: 20,
        VisibilityTimeout: 120,
      }), { abortSignal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
      const message = Messages?.[0];
      if (!message || signal.aborted) continue;
      const { offerId } = stockRefreshMessage.parse(JSON.parse(message.Body ?? ""));
      if (!message.ReceiptHandle) throw new Error("SQS message has no receipt handle.");
      const availableStock = await inventory.countAvailableStockUnits(offerId);
      await redis.set(offerStockCacheKey(offerId), String(availableStock));
      await sqs.send(new DeleteMessageCommand({
        QueueUrl: queueUrl,
        ReceiptHandle: message.ReceiptHandle,
      }), { abortSignal: AbortSignal.timeout(5000) });
    } catch (error) {
      if (signal.aborted) break;
      logger.error("Stock refresh failed; SQS can redeliver an unfinished message.", error);
      await delay(1000, undefined, { signal }).catch(() => undefined);
    }
  }
}
