import type { ProductRegistrationRequestService } from "../../application/product-registration-request.service";

type ProductRegistrationRequestSummary = Awaited<ReturnType<ProductRegistrationRequestService["list"]>>[number];

export type AdminProductRegistrationRequestsResponseDto = {
  items: (Omit<ProductRegistrationRequestSummary, "lastRequestedAt"> & { lastRequestedAt: string })[];
};
