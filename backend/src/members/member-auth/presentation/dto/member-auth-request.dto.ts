import { z } from "zod";
import { memberCredentials } from "../../../shared/presentation/dto/member-credentials.dto";

export const memberLoginInput = memberCredentials.extend({
  accountType: z.enum(["pharmacy", "company", "admin"]).default("pharmacy"),
}).strict();
export const demoLoginAccountType = z.enum(["pharmacy", "company"]).default("pharmacy");
