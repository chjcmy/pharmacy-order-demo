import { Injectable } from "@nestjs/common";
import { DrugProductsRepository } from "../infrastructure/drug-products.repository";
import { MfdsProductClient } from "../infrastructure/mfds-product.client";

const resultLimit = 50;

@Injectable()
export class DrugProductSearchService {
  constructor(
    private readonly drugProducts: DrugProductsRepository,
    private readonly mfds: MfdsProductClient,
  ) {}

  async search(query: string, forceMfds = false) {
    if (!forceMfds) {
      const saved = await this.drugProducts.search(query);
      if (!query || saved.items.length) return { ...saved, source: "saved" as const };
    }

    const page = { pageNo: 1, numOfRows: resultLimit };
    const results = /^\d{9}$/.test(query)
      ? [await this.mfds.search({ ...page, itemCode: query })]
      : await Promise.all([
        this.mfds.search({ ...page, itemName: query }),
        this.mfds.search({ ...page, mainIngredient: query }),
      ]);

    const unique = new Map<string, (typeof results)[number]["items"][number] & { itemCode: string }>();
    for (const result of results) {
      for (const product of result.items) {
        const code = product.itemCode?.trim();
        if (code && !unique.has(code)) unique.set(code, { ...product, itemCode: code });
      }
    }

    const fetched = [...unique.values()];
    await this.drugProducts.save(fetched);

    const items = fetched.slice(0, resultLimit);
    const offerIdsByCode = await this.drugProducts.findOfferIds(items.map(({ itemCode }) => itemCode));
    return {
      items: items.map((product) => ({
        ...product,
        offerIds: offerIdsByCode.get(product.itemCode) ?? [],
      })),
      hasMore: unique.size > resultLimit || results.some(({ totalCount, numOfRows }) => totalCount > numOfRows),
      source: "MFDS" as const,
    };
  }
}
