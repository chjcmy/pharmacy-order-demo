import { BadRequestException, Controller, Get, Header, Inject, Query } from "@nestjs/common";
import { KakaoPharmacySearch } from "../integrations/kakao-pharmacy-search";
import { pharmacySearchQuery } from "./dto/pharmacy-search-request.dto";
import type { PharmacySearchResponseDto } from "./dto/pharmacy-search-response.dto";

@Controller("members")
export class PharmacySearchController {
  constructor(@Inject(KakaoPharmacySearch) private readonly pharmacies: KakaoPharmacySearch) {}

  @Get("pharmacies")
  @Header("Cache-Control", "no-store")
  searchPharmacies(@Query("query") query: unknown): Promise<PharmacySearchResponseDto> {
    const result = pharmacySearchQuery.safeParse(query);
    if (!result.success) throw new BadRequestException("검색할 약국 이름을 입력해 주세요.");
    return this.pharmacies.search(result.data);
  }
}
