import type { DrugProductSearchService } from "../../application/drug-product-search.service";
import type { MfdsProductClient } from "../../infrastructure/mfds-product.client";
import type { MfdsShortageClient } from "../../infrastructure/mfds-shortage.client";

export type SavedDrugProductSearchResponseDto = Awaited<ReturnType<DrugProductSearchService["searchSaved"]>>;
export type MfdsDrugProductSearchResponseDto = Awaited<ReturnType<DrugProductSearchService["searchMfds"]>>;
export type MfdsProductsResponseDto = Awaited<ReturnType<MfdsProductClient["search"]>>;
export type MfdsShortagesResponseDto = Awaited<ReturnType<MfdsShortageClient["search"]>>;
