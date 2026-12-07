import { Injectable } from "@nestjs/common";
import { RedisConnection } from "../../../redis/redis-connection";
import type { CompanyOfferPriceResult } from "../application/company-offer-price.types";

type OfferPriceCacheValue = {
  newPrice: number;
  changedAt: string | null;
};

@Injectable()
export class OfferPriceCache {
  constructor(private readonly redis: RedisConnection) {}

  async save(priceUpdate: CompanyOfferPriceResult): Promise<void> {
    const client = this.requireReadyClient("Redis 연결이 준비되지 않아 최신 단가를 저장할 수 없습니다.");
    const cachedPrice: OfferPriceCacheValue = {
      newPrice: priceUpdate.newPrice,
      changedAt: priceUpdate.changedAt?.toJSON() ?? null,
    };
    await client.set(this.cacheKey(priceUpdate.offerId), JSON.stringify(cachedPrice));
  }

  async get(offerId: string): Promise<OfferPriceCacheValue | null> {
    const client = this.requireReadyClient("Redis 연결이 준비되지 않아 최신 단가를 가져올 수 없습니다.");
    const value: string | null = await client.get(this.cacheKey(offerId));
    const cachedPrice: OfferPriceCacheValue | null = value ? JSON.parse(value) : null;

    if (!cachedPrice) return null;

    return { newPrice: cachedPrice.newPrice, changedAt: cachedPrice.changedAt };
  }

  private cacheKey(offerId: string): string {
    return `offer-price:${offerId}`;
  }

  private requireReadyClient(errorMessage: string): NonNullable<RedisConnection["client"]> {
    const client = this.redis.client;
    if (!client?.isReady) {
      throw new Error(errorMessage);
    }

    return client;
  }
}
