import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Post, Query } from "@nestjs/common";
import { parseInput } from "../../common/parse-input";
import { MembersService } from "../../members/application/members.service";
import { sessionToken } from "../../members/presentation/session-token";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../application/orders.service";
import { PostgresOrderRepository } from "../infrastructure/postgres-order.repository";
import {
  companyReturnShipmentInput,
  confirmReturnPickupInput,
  orderCancellationInput,
  orderIdBodyInput,
  pharmacyStockInput,
  requestReturnInput,
  scheduleReturnPickupInput,
} from "./dto/member-orders-request.dto";
import { orderIdInput, orderIdempotencyKeyInput, orderInput } from "./dto/orders-request.dto";
import type {
  CompanyOrderResponseDto,
  CompanyOrderReturnResponseDto,
  OrderDetailResponseDto,
  OrderReturnResponseDto,
  PharmacyInventoryResponseDto,
  PharmacyStockResponseDto,
  ShipCompanyOrderResponseDto,
} from "./dto/orders-response.dto";

@Controller("members")
export class MemberOrdersController {
  constructor(
    private readonly members: MembersService,
    private readonly orders: PostgresOrderRepository,
    @Inject(ORDERS_USE_CASES) private readonly orderService: OrdersUseCases,
  ) {}

  @Post("pharmacy-orders")
  async createPharmacyOrder(
    @Body() body: unknown,
    @Headers("authorization") authorization?: string,
    @Headers("idempotency-key") key?: string,
  ): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.orderService.createOrder(parseInput(orderInput, body), parseInput(orderIdempotencyKeyInput, key), memberId);
  }

  @Get("pharmacy-inventory")
  @Header("Cache-Control", "no-store")
  async pharmacyInventory(@Headers("authorization") authorization?: string, @Query("orderId") orderId?: string): Promise<PharmacyInventoryResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.orders.pharmacyInventory(memberId, orderId === undefined ? undefined : parseInput(orderIdInput, orderId));
  }

  @Post("pharmacy-receive-order")
  @HttpCode(200)
  async receivePharmacyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const { orderId } = parseInput(orderIdBodyInput, body);
    return this.orders.receivePharmacyOrder(memberId, orderId);
  }

  @Get("pharmacy-returns")
  @Header("Cache-Control", "no-store")
  async pharmacyReturns(@Headers("authorization") authorization?: string, @Query("orderId") orderId?: string): Promise<OrderReturnResponseDto[]> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.orders.pharmacyReturns(memberId, parseInput(orderIdInput, orderId));
  }

  @Post("pharmacy-cancel-order")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async cancelPharmacyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<OrderDetailResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const { orderId, reason } = parseInput(orderCancellationInput, body);
    return this.orderService.cancelPharmacyOrder(memberId, orderId, reason);
  }

  @Post("pharmacy-returns")
  @Header("Cache-Control", "no-store")
  async requestReturn(@Headers("authorization") authorization: string | undefined, @Body() body: unknown): Promise<OrderReturnResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const input = parseInput(requestReturnInput, body);
    return this.orders.requestReturn(memberId, input);
  }

  @Get("company-returns")
  @Header("Cache-Control", "no-store")
  async companyReturns(@Headers("authorization") authorization?: string): Promise<CompanyOrderReturnResponseDto[]> {
    return this.orders.companyReturns(await this.members.companyId(sessionToken(authorization)));
  }

  @Post("company-returns")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async scheduleReturnPickup(@Headers("authorization") authorization: string | undefined, @Body() body: unknown): Promise<OrderReturnResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const input = parseInput(scheduleReturnPickupInput, body);
    return this.orders.scheduleReturnPickup(companyId, input);
  }

  @Post("company-return-pickup")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async confirmReturnPickup(@Headers("authorization") authorization: string | undefined, @Body() body: unknown): Promise<OrderReturnResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { returnId } = parseInput(confirmReturnPickupInput, body);
    return this.orders.confirmReturnPickup(companyId, returnId);
  }

  @Post("pharmacy-stock")
  @HttpCode(200)
  async updatePharmacyStock(@Body() body: unknown, @Headers("authorization") authorization?: string): Promise<PharmacyStockResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    const { productId, expectedStock, stock } = parseInput(pharmacyStockInput, body);
    return this.orders.updatePharmacyStock(memberId, productId, expectedStock, stock);
  }

  @Get("company-orders")
  @Header("Cache-Control", "no-store")
  async companyOrders(@Headers("authorization") authorization?: string): Promise<CompanyOrderResponseDto[]> {
    return this.orders.companyOrders(await this.members.companyId(sessionToken(authorization)));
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
