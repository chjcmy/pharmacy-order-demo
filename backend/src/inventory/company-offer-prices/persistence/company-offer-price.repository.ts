import { Injectable, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { query } from "../../../database/query";
import type { CompanyOfferPriceInput, CompanyOfferPriceResult } from "../application/company-offer-price.types";

@Injectable()
export class CompanyOfferPriceRepository {
  constructor(private readonly db: DataSource) {}

  async setCompanyOfferPrice({ companyId, offerId, unitPriceKrw }: CompanyOfferPriceInput): Promise<CompanyOfferPriceResult> {
    const changedAt: Date = new Date();

    const { rows: [price] } = await query<Omit<CompanyOfferPriceResult, "offerId">>(this.db, `
      UPDATE supplier_offers AS offer SET unit_price_krw = $3, price_changed_at = CASE WHEN offer.unit_price_krw <> $3 THEN $4 ELSE offer.price_changed_at END
      FROM suppliers AS supplier
      WHERE offer.id = $1 AND offer.supplier_id = supplier.id
        AND supplier.pharmaceutical_company_id = $2
      RETURNING OLD.unit_price_krw AS "previousPrice",
          NEW.unit_price_krw AS "newPrice",
          NEW.price_changed_at AS "changedAt"
    `, [offerId, companyId, unitPriceKrw, changedAt]);
    if (!price) throw new NotFoundException("제약사의 판매 품목을 찾을 수 없습니다.");
    return { offerId, ...price };
  }
}
