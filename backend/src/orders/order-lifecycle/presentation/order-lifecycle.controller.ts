import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Post } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../../application/orders.service";
import { companyReturnShipmentInput, orderCancellationInput, orderIdBodyInput } from "./dto/order-lifecycle-request.dto";
import type { CompanyOrderResponseDto, OrderDetailResponseDto, ShipCompanyOrderResponseDto } from "../../shared/presentation/dto/orders-response.dto";

@Controller("members")
export class OrderLifecycleController {
  constructor(
    private readonly members: MembersService,
    @Inject(ORDERS_USE_CASES) private readonly orderService: OrdersUseCases,
  ) {}

  @Post("pharmacy-receive-order")
  @HttpCode(200)
  async receivePharmacyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const { orderId } = parseInput(orderIdBodyInput, body);
    return this.orderService.receivePharmacyOrder(memberId, orderId);
  }

  @Post("pharmacy-cancel-order")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async cancelPharmacyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const { orderId, reason } = parseInput(orderCancellationInput, body);
    return this.orderService.cancelPharmacyOrder(memberId, orderId, reason);
  }

  @Get("company-orders")
  @Header("Cache-Control", "no-store")
  async companyOrders(@Headers("authorization") authorization?: string): Promise<CompanyOrderResponseDto[]> {
    return this.orderService.companyOrders(await this.members.companyId(sessionToken(authorization)));
  }

  @Post("company-ship-order")
  @Header("Cache-Control", "no-store")
  async shipCompanyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<ShipCompanyOrderResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const parsed = orderIdBodyInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException("주문 번호를 확인해 주세요.");
    return this.orderService.shipCompanyOrder(companyId, parsed.data.orderId);
  }

  @Post("company-cancel-order")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async cancelCompanyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<OrderDetailResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { orderId, reason } = parseInput(orderCancellationInput, body);
    return this.orderService.cancelCompanyOrder(companyId, orderId, reason);
  }

  @Post("company-return-shipment")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async updateCompanyReturnShipment(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<OrderDetailResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { orderId, action } = parseInput(companyReturnShipmentInput, body);
    return this.orderService.updateCompanyReturnShipment(companyId, orderId, action);
  }
}
