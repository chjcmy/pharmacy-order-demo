import { Body, Controller, Get, Headers, Inject, Param, Post } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "../../common/parse-input";
import { orderInput } from "./order-input";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../application/orders.service";

@Controller("orders")
export class OrdersController {
  constructor(
    @Inject(ORDERS_USE_CASES)
    private readonly store: OrdersUseCases,
  ) {}

  @Get()
  orders() {
    return this.store.orders();
  }

  @Get(":id")
  order(@Param("id") id: string) {
    return this.store.order(id);
  }

  @Get(":id/supplier-offers")
  supplierOffers(@Param("id") id: string) {
    return this.store.supplierOffers(id);
  }

  @Post()
  create(@Body() body: unknown, @Headers("idempotency-key") key?: string) {
    const requestKey = parseInput(z.uuid(), key);
    return this.store.createOrder(parseInput(orderInput, body), requestKey);
  }
}
