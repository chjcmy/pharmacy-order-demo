import { BadRequestException, Injectable, Logger, type MessageEvent } from "@nestjs/common";
import { filter, map, Subject, type Observable } from "rxjs";
import { RedisConnection } from "../../../redis/redis-connection";
import { offerStockCacheKey } from "../../shared/application/stock-cache-key";
import type { StockChange } from "../../shared/application/stock-changed.decorator";
import type { CompanyOfferPriceResult } from "./company-offer-price.types";

@Injectable()
export class OfferPriceStreamService {
  private readonly logger = new Logger(OfferPriceStreamService.name);
  private readonly changes = new Subject<{ offerId: string; event: MessageEvent }>();

  constructor(private readonly redis: RedisConnection) {}

  publish(priceUpdate: CompanyOfferPriceResult): void {
    const { offerId, newPrice } = priceUpdate;
    this.changes.next({ offerId, event: { type: "offer-price", data: { offerId, unitPriceKrw: newPrice } } });
  }

  async publishStock(change: StockChange): Promise<void> {
    const { offerId } = change;
    let availableStock = change.availableStock;
    try {
      const client = this.redis.client;
      if (!client?.isReady) throw new Error("Redis is unavailable");
      const key = offerStockCacheKey(offerId);
      await client.set(key, String(availableStock));
      const cached = await client.get(key);
      const cachedStock = Number(cached);
      if (cached !== null && Number.isSafeInteger(cachedStock) && cachedStock >= 0) {
        availableStock = cachedStock;
      }
    } catch (error) {
      this.logger.warn(`Stock cache update failed for offer ${offerId}: ${String(error)}`);
    }
    this.emitStock({ offerId, availableStock });
  }

  private emitStock(change: StockChange): void {
    this.changes.next({ offerId: change.offerId, event: { type: "offer-stock", data: change } });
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

    return this.changes.pipe(
      filter((change) => offerIds.has(change.offerId)),
      map((change) => change.event),
    );
  }
}
