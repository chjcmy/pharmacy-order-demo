import { Injectable } from "@nestjs/common";
import type { DrugProductSearchCategory } from "../domain/drug-product-search-category";
import { DrugProductsRepository } from "../infrastructure/drug-products.repository";
import { MfdsProductClient } from "../infrastructure/mfds-product.client";

const resultLimit = 50;

@Injectable()
export class DrugProductSearchService {
  constructor(
    private readonly drugProducts: DrugProductsRepository,
    private readonly mfds: MfdsProductClient,
  ) {}

  async searchSaved(query: string, category: DrugProductSearchCategory) {
    const saved = await this.drugProducts.search(query, category);
    return { ...saved, source: "saved" as const };
  }

  async searchMfds(query: string, category: DrugProductSearchCategory) {
    const page = { pageNo: 1, numOfRows: resultLimit };
    const criteria = category === "mainIngredient" ? { mainIngredient: query }
      : /^\d{9}$/.test(query) ? { itemCode: query }
      : { itemName: query };
    const result = await this.mfds.search({ ...page, ...criteria });

    const unique = new Map<string, (typeof result.items)[number] & { itemCode: string }>();
    for (const product of result.items) {
      const code = product.itemCode?.trim();
      if (code && !unique.has(code)) unique.set(code, { ...product, itemCode: code });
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
      hasMore: unique.size > resultLimit || result.totalCount > result.numOfRows,
      source: "MFDS" as const,
    };
  }
}
