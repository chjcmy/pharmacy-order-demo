import type { CompanyOfferPriceResult } from "../../application/company-offer-price.types";

export type CompanyOfferPriceResponseDto = Pick<CompanyOfferPriceResult, "offerId" | "newPrice" | "changedAt">;
