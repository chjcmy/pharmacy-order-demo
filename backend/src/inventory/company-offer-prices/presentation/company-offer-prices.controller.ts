import { Body, Controller, Header, Headers, HttpCode, Post, Query, Sse } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { CompanyOfferPriceService } from "../application/company-offer-price.service";
import { OfferPriceStreamService } from "../application/offer-price-stream.service";
import { companyOfferPriceInput } from "./dto/company-offer-price-request.dto";
import type { CompanyOfferPriceResponseDto } from "./dto/company-offer-price-response.dto";

@Controller("members")
export class CompanyOfferPricesController {
  constructor(
    private readonly members: MembersService,
    private readonly prices: CompanyOfferPriceService,
    private readonly priceStream: OfferPriceStreamService,
  ) {}

  @Post("company-offer-price")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async setCompanyOfferPrice(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<CompanyOfferPriceResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const input = parseInput(companyOfferPriceInput, body);
    const { offerId, newPrice, changedAt } = await this.prices.setCompanyOfferPrice({ ...input, companyId });
    return { offerId, newPrice, changedAt };
  }

  @Sse("pharmacy-offer-prices")
  async pharmacyOfferPriceStream(
    @Headers("authorization") authorization: string | undefined,
    @Query("offerIds") offerIds: unknown,
  ) {
    const pharmacyId = await this.members.pharmacyId(sessionToken(authorization));
    return this.priceStream.subscribe(pharmacyId, offerIds);
  }
}
