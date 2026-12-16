import { Body, Controller, Get, Header, Headers, HttpCode, Post, Query } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { ProductInterestService } from "../application/product-interest.service";
import { productInterestDays, productInterestInput } from "./dto/product-interest-request.dto";
import type { AdminProductInterestResponseDto, RecordProductInterestResponseDto } from "./dto/product-interest-response.dto";

@Controller("members")
export class ProductInterestController {
  constructor(
    private readonly members: MembersService,
    private readonly productInterest: ProductInterestService,
  ) {}

  @Get("admin-product-interest")
  @Header("Cache-Control", "no-store")
  async adminProductInterest(
    @Headers("authorization") authorization?: string, @Query("days") days?: unknown,
  ): Promise<AdminProductInterestResponseDto> {
    await this.members.requireAdmin(sessionToken(authorization));
    const period = parseInput(productInterestDays, days);
    return { days: period, items: await this.productInterest.list(period) };
  }

  @Post("pharmacy-product-interest")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async recordProductInterest(
    @Body() body: unknown, @Headers("authorization") authorization?: string,
  ): Promise<RecordProductInterestResponseDto> {
    const pharmacyMemberId = await this.members.pharmacyId(sessionToken(authorization));
    const { itemCode } = parseInput(productInterestInput, body);
    await this.productInterest.record(pharmacyMemberId, itemCode);
    return { recorded: true };
  }
}
