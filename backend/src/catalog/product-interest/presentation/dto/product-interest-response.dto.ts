import type { ProductInterestService } from "../../application/product-interest.service";

export type AdminProductInterestResponseDto = {
  days: number;
  items: Awaited<ReturnType<ProductInterestService["list"]>>;
};

export type RecordProductInterestResponseDto = { recorded: true };
