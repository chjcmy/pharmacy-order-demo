import type { OrderDetail } from "../../../../common/contracts";

export type {
  CompanyOrderReturn as CompanyOrderReturnResponseDto,
  Order as OrderResponseDto,
  OrderDetail as OrderDetailResponseDto,
  OrderReturn as OrderReturnResponseDto,
  PharmacyInventory as PharmacyInventoryResponseDto,
  SupplierOfferComparison as SupplierOfferComparisonResponseDto,
} from "../../../../common/contracts";

export type CompanyOrderResponseDto = OrderDetail & { specification: string };
export type PharmacyStockResponseDto = { stock: number };
export type ShipCompanyOrderResponseDto = { shippedAt: string };
