export type CompanyOfferPriceInput = {
  companyId: string;
  offerId: string;
  unitPriceKrw: number;
};

export type CompanyOfferPriceResult = {
  offerId: string;
  previousPrice: number | null;
  newPrice: number;
  changedAt: Date | null;
};
