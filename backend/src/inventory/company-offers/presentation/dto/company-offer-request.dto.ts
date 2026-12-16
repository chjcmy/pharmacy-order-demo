import { z } from "zod";
import { offerId } from "../../../shared/presentation/dto/offer-id.dto";

export const registerCompanyOfferInput = z.object({
  itemCode: z.string().trim().regex(/^\d{9}$/),
  specification: z.string().trim().min(1),
  stock: z.number().int().min(0).max(2147483647),
  unitPriceKrw: z.number().int().min(1).max(2_147_483_647),
}).strict();

export const companyOfferPhotoInput = z.object({ offerId }).strict();
