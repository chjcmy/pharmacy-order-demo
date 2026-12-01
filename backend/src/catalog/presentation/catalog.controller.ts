import { Controller, Get, Query } from "@nestjs/common";
import { MfdsProductClient } from "../infrastructure/mfds-product.client";
import { MfdsShortageClient } from "../infrastructure/mfds-shortage.client";
import { DrugProductSearchService } from "../application/drug-product-search.service";
import { DrugSearchQueryDto, DrugSearchQueryPipe, MfdsSearchQueryDto, mfdsSearchQueryPipe } from "./dto/catalog-query.dto";
import type {
  MfdsDrugProductSearchResponseDto, MfdsProductsResponseDto, MfdsShortagesResponseDto, SavedDrugProductSearchResponseDto,
} from "./dto/catalog-response.dto";

@Controller("catalog")
export class CatalogController {
  constructor(
    private readonly shortages: MfdsShortageClient,
    private readonly products: MfdsProductClient,
    private readonly drugProducts: DrugProductSearchService,
  ) {}

  @Get("drug-products")
  searchDrugProducts(@Query(new DrugSearchQueryPipe(true)) query: DrugSearchQueryDto): Promise<SavedDrugProductSearchResponseDto> {
    return this.drugProducts.searchSaved(query.q, query.category);
  }

  @Get("drug-products/mfds")
  searchMfdsDrugProducts(@Query(new DrugSearchQueryPipe()) query: DrugSearchQueryDto): Promise<MfdsDrugProductSearchResponseDto> {
    return this.drugProducts.searchMfds(query.q, query.category);
  }

  @Get("products")
  searchProducts(@Query(mfdsSearchQueryPipe) query: MfdsSearchQueryDto): Promise<MfdsProductsResponseDto> {
    return this.products.search(query);
  }

  @Get("shortages")
  searchShortages(@Query(mfdsSearchQueryPipe) query: MfdsSearchQueryDto): Promise<MfdsShortagesResponseDto> {
    return this.shortages.search(query);
  }
}
