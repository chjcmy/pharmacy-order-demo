import { Body, Controller, Headers, Inject, Post } from "@nestjs/common";
import { parseInput } from "../../src/common/parse-input";
import { MembersService } from "../../src/members/application/members.service";
import { sessionToken } from "../../src/members/member-auth/presentation/session-token";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../../src/orders/application/orders.service";
import { orderIdempotencyKeyInput, orderInput } from "../../src/orders/order-placement/presentation/dto/orders-request.dto";
import type { OrderDetailResponseDto } from "../../src/orders/shared/presentation/dto/orders-response.dto";

@Controller("test-settled-orders")
export class SettledOrderTestController {
  constructor(
    private readonly members: MembersService,
    @Inject(ORDERS_USE_CASES) private readonly orderService: OrdersUseCases,
  ) {}

  @Post()
  async createPharmacyOrder(
    @Body() body: unknown,
    @Headers("authorization") authorization?: string,
    @Headers("idempotency-key") key?: string,
  ): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.orderService.createOrder(parseInput(orderInput, body), parseInput(orderIdempotencyKeyInput, key), memberId);
  }
}
