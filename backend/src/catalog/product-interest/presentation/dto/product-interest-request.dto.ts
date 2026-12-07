import { z } from "zod";

export const productInterestInput = z.object({ itemCode: z.string().regex(/^\d{9}$/) }).strict();
export const productInterestDays = z.string().regex(/^\d{1,3}$/).transform(Number)
  .pipe(z.number().int().min(1).max(365)).default(30);
