import { Injectable, Logger } from "@nestjs/common";
import { PostgresInventoryRepository } from "../../persistence/postgres-inventory.repository";
import { OfferPriceCache } from "../integrations/offer-price-cache";
import type { CompanyOfferPriceInput, CompanyOfferPriceResult } from "./company-offer-price.types";
import { OfferPriceStreamService } from "./offer-price-stream.service";

@Injectable()
export class CompanyOfferPriceService {
  private readonly logger = new Logger(CompanyOfferPriceService.name);

  constructor(
    private readonly inventory: PostgresInventoryRepository,
    private readonly priceCache: OfferPriceCache,
    private readonly priceStream: OfferPriceStreamService,
  ) {}

  async setCompanyOfferPrice(input: CompanyOfferPriceInput): Promise<CompanyOfferPriceResult> {
    const priceUpdate: CompanyOfferPriceResult = await this.inventory.setCompanyOfferPrice(input);

    try {
      await this.priceCache.save(priceUpdate);
    } catch (error) {
      this.logger.error(
        `최신 단가를 Redis에 저장하지 못했습니다. offerId=${priceUpdate.offerId}`,
        error,
      );
    }

    if (priceUpdate.previousPrice !== priceUpdate.newPrice) {
      this.priceStream.publish(priceUpdate);
    }

    return priceUpdate;
  }
}
