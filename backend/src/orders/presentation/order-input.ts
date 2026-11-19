import { z } from "zod";

export const orderInput = z.object({
  itemId: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(10000),
  parentOrderId: z.uuid().optional(),
}).strict();
