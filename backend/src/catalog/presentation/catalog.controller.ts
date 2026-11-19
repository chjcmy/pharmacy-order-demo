import { BadRequestException, Controller, Get, Query } from "@nestjs/common";
import { z } from "zod";
import { MfdsProductClient } from "../infrastructure/mfds-product.client";
import { MfdsShortageClient } from "../infrastructure/mfds-shortage.client";
import { DrugProductSearchService } from "../application/drug-product-search.service";

const searchQuery = z.object({
  itemName: z.string().trim().min(1).max(100),
  entpName: z.string().trim().min(1).max(100).optional(),
  pageNo: z.coerce.number().int().min(1).max(10000).default(1),
  numOfRows: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

@Controller("catalog")
export class CatalogController {
  constructor(
    private readonly shortages: MfdsShortageClient,
    private readonly products: MfdsProductClient,
    private readonly drugProducts: DrugProductSearchService,
  ) {}

  @Get("drug-products")
  searchDrugProducts(@Query("q") query: unknown, @Query("source") source: unknown) {
    const result = z.string().trim().max(100).safeParse(query ?? "");
    if (!result.success) throw new BadRequestException("제품명, 품목코드 또는 주성분을 100자 이내로 입력해 주세요.");
    if (source !== undefined && source !== "mfds") throw new BadRequestException("조회 출처를 확인해 주세요.");
    if (source === "mfds" && !result.data) throw new BadRequestException("식약처에서 검색할 의약품을 입력해 주세요.");
    return this.drugProducts.search(result.data, source === "mfds");
  }

  @Get("products")
  searchProducts(@Query() query: unknown) {
    return this.products.search(this.parseSearch(query));
  }

  @Get("shortages")
  searchShortages(@Query() query: unknown) {
    return this.shortages.search(this.parseSearch(query));
  }

  private parseSearch(query: unknown) {
    const parsed = searchQuery.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException("품목명과 조회 페이지 값을 확인해 주세요.");
    }
    return parsed.data;
  }
}
