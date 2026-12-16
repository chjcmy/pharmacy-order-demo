import { Controller, Get, Query } from "@nestjs/common";
import { MfdsProductClient } from "../integrations/mfds-product.client";
import { DrugProductSearchService } from "../application/drug-product-search.service";
import { DrugSearchQueryDto, DrugSearchQueryPipe } from "./dto/drug-search-query.dto";
import { MfdsSearchQueryDto, mfdsSearchQueryPipe } from "../../shared/presentation/dto/mfds-search-query.dto";
import type {
  MfdsDrugProductSearchResponseDto, MfdsProductsResponseDto, SavedDrugProductSearchResponseDto,
} from "./dto/drug-search-response.dto";

@Controller("catalog")
export class CatalogController {
  constructor(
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
}
