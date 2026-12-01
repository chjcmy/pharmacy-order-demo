import type { Inventory } from "../../../common/contracts";
import type { CompanyProduct } from "../../application/inventory-use-cases";

export type InventoryResponseDto = Inventory;
export type InventoryListResponseDto = InventoryResponseDto[];
export type CompanyProductsResponseDto = CompanyProduct[];

export type RegisterCompanyOfferResponseDto = {
  created: boolean;
  items: InventoryListResponseDto;
};
