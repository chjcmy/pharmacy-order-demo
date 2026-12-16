import { z } from "zod";

export const offerId = z.string().trim().min(1).max(200);
