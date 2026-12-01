import { z } from "zod";

export const pharmacySearchQuery = z.string().trim().min(1).max(100);
