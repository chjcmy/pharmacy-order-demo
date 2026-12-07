import { z } from "zod";
import { offerId } from "../../../shared/presentation/dto/offer-id.dto";

export const companyOfferAvailabilityInput = z.object({
  offerId,
  salesPaused: z.boolean(),
}).strict();

export const companyOfferStockInput = z.object({
  offerId,
  expectedStock: z.number().int().min(0).max(2_147_483_647),
  quantity: z.number().int().min(1).max(2_147_483_647),
}).strict();
