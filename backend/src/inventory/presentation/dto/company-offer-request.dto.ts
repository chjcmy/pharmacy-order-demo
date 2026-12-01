import { z } from "zod";

const offerId = z.string().trim().min(1).max(200);

export const registerCompanyOfferInput = z.object({
  itemCode: z.string().trim().regex(/^\d{9}$/),
  specification: z.string().trim().min(1),
  stock: z.number().int().min(0).max(2147483647),
}).strict();

export const companyOfferAvailabilityInput = z.object({
  offerId,
  salesPaused: z.boolean(),
}).strict();

export const companyOfferPhotoInput = z.object({ offerId }).strict();

export const companyOfferPriceInput = z.object({
  offerId,
  unitPriceKrw: z.number().int().min(1).max(2_147_483_647),
}).strict();

export const companyOfferStockInput = z.object({
  offerId,
  expectedStock: z.number().int().min(0).max(2_147_483_647),
  quantity: z.number().int().min(1).max(2_147_483_647),
}).strict();
