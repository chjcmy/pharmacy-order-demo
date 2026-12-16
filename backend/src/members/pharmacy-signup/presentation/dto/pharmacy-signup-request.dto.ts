import { z } from "zod";
import { pharmacyCoordinates } from "../../../domain/pharmacy-coordinates";
import { memberCredentials } from "../../../shared/presentation/dto/member-credentials.dto";
import { businessRegistration } from "../../domain/business-registration";

export const memberSignupInput = memberCredentials.extend({
  pharmacyName: z.string().trim().min(1).max(100),
  pharmacyAddress: z.string().trim().min(1).max(250),
  business: businessRegistration,
  pharmacyCoordinates: pharmacyCoordinates.optional(),
}).strict();

export const multipartSignupFields = z.object({ registration: z.string() }).strict();
