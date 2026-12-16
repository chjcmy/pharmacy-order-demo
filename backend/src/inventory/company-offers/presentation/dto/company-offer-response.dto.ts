import type { CompanyProduct } from "../../application/company-offers.types";
import type { InventoryListResponseDto } from "../../../shared/presentation/dto/inventory-response.dto";

export type CompanyProductsResponseDto = CompanyProduct[];

export type RegisterCompanyOfferResponseDto = {
  created: boolean;
  items: InventoryListResponseDto;
};
