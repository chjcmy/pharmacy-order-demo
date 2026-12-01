import { z } from "zod";
import { businessRegistration } from "../../domain/business-registration";
import { pharmacyCoordinates } from "../../domain/pharmacy-coordinates";

const credentials = z.object({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(128),
});

export const memberSignupInput = credentials.extend({
  pharmacyName: z.string().trim().min(1).max(100),
  pharmacyAddress: z.string().trim().min(1).max(250),
  business: businessRegistration,
  pharmacyCoordinates: pharmacyCoordinates.optional(),
}).strict();

export const multipartSignupFields = z.object({ registration: z.string() }).strict();
export const memberLoginInput = credentials.extend({
  accountType: z.enum(["pharmacy", "company", "admin"]).default("pharmacy"),
}).strict();
export const demoLoginAccountType = z.enum(["pharmacy", "company"]).default("pharmacy");
