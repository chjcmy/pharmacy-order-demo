import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Post, Query } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../../application/orders.service";
import { orderIdInput } from "../../shared/presentation/dto/order-id.dto";
import { confirmReturnPickupInput, requestReturnInput, scheduleReturnPickupInput } from "./dto/order-returns-request.dto";
import type { CompanyOrderReturnResponseDto, OrderReturnResponseDto } from "../../shared/presentation/dto/orders-response.dto";

@Controller("members")
export class OrderReturnsController {
  constructor(
    private readonly members: MembersService,
    @Inject(ORDERS_USE_CASES) private readonly orderService: OrdersUseCases,
  ) {}

  @Get("pharmacy-returns")
  @Header("Cache-Control", "no-store")
  async pharmacyReturns(@Headers("authorization") authorization?: string, @Query("orderId") orderId?: string): Promise<OrderReturnResponseDto[]> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.orderService.pharmacyReturns(memberId, parseInput(orderIdInput, orderId));
  }

  @Post("pharmacy-returns")
  @Header("Cache-Control", "no-store")
  async requestReturn(@Headers("authorization") authorization: string | undefined, @Body() body: unknown): Promise<OrderReturnResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const input = parseInput(requestReturnInput, body);
    return this.orderService.requestReturn(memberId, input);
  }

  @Get("company-returns")
  @Header("Cache-Control", "no-store")
  async companyReturns(@Headers("authorization") authorization?: string): Promise<CompanyOrderReturnResponseDto[]> {
    return this.orderService.companyReturns(await this.members.companyId(sessionToken(authorization)));
  }

  @Post("company-returns")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async scheduleReturnPickup(@Headers("authorization") authorization: string | undefined, @Body() body: unknown): Promise<OrderReturnResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const input = parseInput(scheduleReturnPickupInput, body);
    return this.orderService.scheduleReturnPickup(companyId, input);
  }

  @Post("company-return-pickup")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async confirmReturnPickup(@Headers("authorization") authorization: string | undefined, @Body() body: unknown): Promise<OrderReturnResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { returnId } = parseInput(confirmReturnPickupInput, body);
    return this.orderService.confirmReturnPickup(companyId, returnId);
  }
}
