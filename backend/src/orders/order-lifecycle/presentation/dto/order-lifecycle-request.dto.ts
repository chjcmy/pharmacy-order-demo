import { z } from "zod";
import { orderIdInput } from "../../../shared/presentation/dto/order-id.dto";

export const orderCancellationInput = z.object({
  orderId: orderIdInput,
  reason: z.string().trim().min(1).max(500),
}).strict();

export const orderIdBodyInput = z.object({ orderId: orderIdInput }).strict();

export const companyReturnShipmentInput = z.object({
  orderId: orderIdInput,
  action: z.enum(["dispatch", "receive"]),
}).strict();
