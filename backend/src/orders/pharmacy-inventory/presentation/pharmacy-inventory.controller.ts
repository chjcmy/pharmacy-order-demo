import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Post, Query } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../../application/orders.service";
import { orderIdInput } from "../../shared/presentation/dto/order-id.dto";
import { pharmacyStockInput } from "./dto/pharmacy-stock-request.dto";
import type { PharmacyInventoryResponseDto, PharmacyStockResponseDto } from "../../shared/presentation/dto/orders-response.dto";

@Controller("members")
export class PharmacyInventoryController {
  constructor(
    private readonly members: MembersService,
    @Inject(ORDERS_USE_CASES) private readonly orderService: OrdersUseCases,
  ) {}

  @Get("pharmacy-inventory")
  @Header("Cache-Control", "no-store")
  async pharmacyInventory(@Headers("authorization") authorization?: string, @Query("orderId") orderId?: string): Promise<PharmacyInventoryResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.orderService.pharmacyInventory(memberId, orderId === undefined ? undefined : parseInput(orderIdInput, orderId));
  }

  @Post("pharmacy-stock")
  @HttpCode(200)
  async updatePharmacyStock(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<PharmacyStockResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const { productId, expectedStock, stock } = parseInput(pharmacyStockInput, body);
    return this.orderService.updatePharmacyStock(memberId, productId, expectedStock, stock);
  }
}
