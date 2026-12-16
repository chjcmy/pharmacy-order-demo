import { Body, Controller, Header, Headers, HttpCode, Post } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { CompanyOfferStockService } from "../application/company-offer-stock.service";
import { companyOfferAvailabilityInput, companyOfferStockInput } from "./dto/company-offer-stock-request.dto";
import type { InventoryListResponseDto } from "../../shared/presentation/dto/inventory-response.dto";

@Controller("members")
export class CompanyOfferStockController {
  constructor(
    private readonly members: MembersService,
    private readonly stock: CompanyOfferStockService,
  ) {}

  @Post("company-offer-availability")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async setCompanyOfferAvailability(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { offerId, salesPaused } = parseInput(companyOfferAvailabilityInput, body);
    return this.stock.setCompanyOfferAvailability(companyId, offerId, salesPaused);
  }

  @Post("company-offer-stock")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async addCompanyOfferStock(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { offerId, expectedStock, quantity } = parseInput(companyOfferStockInput, body);
    return this.stock.addCompanyOfferStock(companyId, offerId, expectedStock, quantity);
  }
}
