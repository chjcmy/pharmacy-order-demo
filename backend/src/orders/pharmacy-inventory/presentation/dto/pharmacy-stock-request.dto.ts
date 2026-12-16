import { z } from "zod";

export const pharmacyStockInput = z.object({
  productId: z.string().regex(/^[1-9][0-9]{0,18}$/).refine((id) => id.length < 19 || id <= "9223372036854775807"),
  expectedStock: z.number().int().min(0).max(2147483647),
  stock: z.number().int().min(0).max(2147483647),
}).strict();
