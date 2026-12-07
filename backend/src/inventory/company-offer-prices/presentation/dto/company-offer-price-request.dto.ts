import { z } from "zod";
import { offerId } from "../../../shared/presentation/dto/offer-id.dto";

export const companyOfferPriceInput = z.object({
  offerId,
  unitPriceKrw: z.number().int().min(1).max(2_147_483_647),
}).strict();
