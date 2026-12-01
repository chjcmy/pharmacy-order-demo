import { Body, Controller, Get, Header, Headers, Inject, Param, Post } from "@nestjs/common";
import { parseInput } from "../../common/parse-input";
import { MembersService } from "../../members/application/members.service";
import { sessionToken } from "../../members/presentation/session-token";
import { orderIdInput, orderIdempotencyKeyInput, orderInput } from "./dto/orders-request.dto";
import type { OrderDetailResponseDto, OrderResponseDto, SupplierOfferComparisonResponseDto } from "./dto/orders-response.dto";
import { ORDERS_USE_CASES, type OrderPlacementUseCases } from "../application/orders.service";

@Controller("orders")
export class OrdersController {
  constructor(
    @Inject(ORDERS_USE_CASES)
    private readonly store: OrderPlacementUseCases,
    @Inject(MembersService) private readonly members: MembersService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async orders(@Headers("authorization") authorization?: string): Promise<OrderResponseDto[]> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.store.orders(memberId);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  async order(@Param("id") id: string, @Headers("authorization") authorization?: string): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.store.order(parseInput(orderIdInput, id), memberId);
  }

  @Get(":id/supplier-offers")
  @Header("Cache-Control", "no-store")
  async supplierOffers(@Param("id") id: string, @Headers("authorization") authorization?: string): Promise<SupplierOfferComparisonResponseDto[]> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.store.supplierOffers(parseInput(orderIdInput, id), memberId);
  }

  @Post()
  async create(
    @Body() body: unknown,
    @Headers("authorization") authorization?: string,
    @Headers("idempotency-key") key?: string,
  ): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const requestKey = parseInput(orderIdempotencyKeyInput, key);
    return this.store.createOrder(parseInput(orderInput, body), requestKey, memberId);
  }
}
