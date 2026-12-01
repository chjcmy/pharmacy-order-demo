import type { ProductRegistrationRequestSummary } from "../../infrastructure/product-registration-request.repository";

export type AdminProductRegistrationRequestsResponseDto = {
  items: (Omit<ProductRegistrationRequestSummary, "lastRequestedAt"> & { lastRequestedAt: string })[];
};
