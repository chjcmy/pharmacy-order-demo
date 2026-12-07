import type { CompanyProduct } from "../../../application/inventory-use-cases";
import type { InventoryListResponseDto } from "../../../shared/presentation/dto/inventory-response.dto";

export type CompanyProductsResponseDto = CompanyProduct[];

export type RegisterCompanyOfferResponseDto = {
  created: boolean;
  items: InventoryListResponseDto;
};
