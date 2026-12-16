import { Controller, Get, Query } from "@nestjs/common";
import { MfdsShortageClient } from "../integrations/mfds-shortage.client";
import { MfdsSearchQueryDto, mfdsSearchQueryPipe } from "../../shared/presentation/dto/mfds-search-query.dto";
import type { MfdsShortagesResponseDto } from "./dto/supply-shortages-response.dto";

@Controller("catalog")
export class SupplyShortagesController {
  constructor(private readonly shortages: MfdsShortageClient) {}

  @Get("shortages")
  searchShortages(@Query(mfdsSearchQueryPipe) query: MfdsSearchQueryDto): Promise<MfdsShortagesResponseDto> {
    return this.shortages.search(query);
  }
}
