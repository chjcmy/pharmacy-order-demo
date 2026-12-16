import type { DrugProductSearchService } from "../../application/drug-product-search.service";
import type { MfdsProductClient } from "../../integrations/mfds-product.client";

export type SavedDrugProductSearchResponseDto = Awaited<ReturnType<DrugProductSearchService["searchSaved"]>>;
export type MfdsDrugProductSearchResponseDto = Awaited<ReturnType<DrugProductSearchService["searchMfds"]>>;
export type MfdsProductsResponseDto = Awaited<ReturnType<MfdsProductClient["search"]>>;
