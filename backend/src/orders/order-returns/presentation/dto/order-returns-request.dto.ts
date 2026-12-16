import { z } from "zod";
import { orderIdInput } from "../../../shared/presentation/dto/order-id.dto";

export const requestReturnInput = z.object({
  orderId: orderIdInput,
  requestKey: z.uuid(),
  quantity: z.number().int().min(1).max(10000),
  reason: z.string().trim().min(1).max(500),
}).strict();

export const scheduleReturnPickupInput = z.object({
  returnId: z.uuid(),
  carrier: z.string().trim().min(1).max(100),
  pickupDate: z.iso.date(),
  pickupReference: z.string().trim().min(1).max(100).optional(),
}).strict();

export const confirmReturnPickupInput = z.object({ returnId: z.uuid() }).strict();
