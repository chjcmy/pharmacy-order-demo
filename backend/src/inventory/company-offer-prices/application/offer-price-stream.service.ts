import { BadRequestException, Injectable, type MessageEvent } from "@nestjs/common";
import { filter, map, Subject, type Observable } from "rxjs";
import type { CompanyOfferPriceResult } from "./company-offer-price.types";

@Injectable()
export class OfferPriceStreamService {
  private readonly priceChanges = new Subject<CompanyOfferPriceResult>();

  publish(priceUpdate: CompanyOfferPriceResult): void {
    this.priceChanges.next(priceUpdate);
  }

  subscribe(_pharmacyId: string, rawOfferIds: unknown): Observable<MessageEvent> {
    const offerIds: Set<string> = new Set(
      typeof rawOfferIds === "string"
        ? rawOfferIds.split(",").map((id) => id.trim()).filter(Boolean)
        : [],
    );

    if (offerIds.size === 0) {
      throw new BadRequestException("구독할 판매 품목 ID를 입력해 주세요.");
    }

    return this.priceChanges.pipe(
      filter((priceUpdate) => offerIds.has(priceUpdate.offerId)),
      map((priceUpdate): MessageEvent => ({
        type: "offer-price",
        data: {
          offerId: priceUpdate.offerId,
          unitPriceKrw: priceUpdate.newPrice,
        },
      })),
    );
  }
}
