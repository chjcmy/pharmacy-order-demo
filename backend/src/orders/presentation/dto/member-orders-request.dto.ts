import { z } from "zod";
import { orderIdInput } from "./orders-request.dto";

export const pharmacyStockInput = z.object({
  productId: z.string().regex(/^[1-9][0-9]{0,18}$/).refine((id) => id.length < 19 || id <= "9223372036854775807"),
  expectedStock: z.number().int().min(0).max(2147483647),
  stock: z.number().int().min(0).max(2147483647),
}).strict();
export const orderCancellationInput = z.object({
  orderId: orderIdInput,
  reason: z.string().trim().min(1).max(500),
}).strict();

export const orderIdBodyInput = z.object({ orderId: orderIdInput }).strict();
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
export const companyReturnShipmentInput = z.object({
  orderId: orderIdInput,
  action: z.enum(["dispatch", "receive"]),
}).strict();
