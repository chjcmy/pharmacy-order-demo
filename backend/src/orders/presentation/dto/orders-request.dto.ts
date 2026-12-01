import { z } from "zod";

export const orderIdInput = z.uuid();
export const orderIdempotencyKeyInput = z.uuid();

export const orderInput = z.object({
  itemId: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(10000),
  parentOrderId: z.uuid().optional(),
  expectedUnitPriceKrw: z.number().int().min(1).max(2_147_483_647).optional(),
}).strict();
