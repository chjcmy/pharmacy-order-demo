import { z } from "zod";

export const stockRefreshMessage = z.object({ offerId: z.string().min(1).max(100) }).strict();

export function inventoryQueueUrl(): string | undefined {
  const url = process.env.INVENTORY_STOCK_QUEUE_URL?.trim();
  if (url && !new URL(url).pathname.endsWith(".fifo")) {
    throw new Error("INVENTORY_STOCK_QUEUE_URL must point to an SQS FIFO queue.");
  }
  return url || undefined;
}
