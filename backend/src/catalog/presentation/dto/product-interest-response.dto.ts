import type { ProductInterestRepository } from "../../infrastructure/product-interest.repository";

export type AdminProductInterestResponseDto = {
  days: number;
  items: Awaited<ReturnType<ProductInterestRepository["list"]>>;
};

export type RecordProductInterestResponseDto = { recorded: true };
