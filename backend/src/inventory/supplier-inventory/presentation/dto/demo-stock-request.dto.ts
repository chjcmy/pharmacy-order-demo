import { z } from "zod";

export const demoStockInput = z.object({ stock: z.number().int().min(0).max(10000) }).strict();
