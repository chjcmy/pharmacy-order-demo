import { Body, Controller, Headers, Post } from "@nestjs/common";
import { z } from "zod";
import { MembersService } from "../../members/application/members.service";
import { sessionToken } from "../../members/member-auth/presentation/session-token";
import { parseInput } from "../../common/parse-input";
import { OrderPaymentService } from "./order-payment.service";
import { orderInput, orderIdempotencyKeyInput } from "../order-placement/presentation/dto/orders-request.dto";

@Controller("members")
export class OrderPaymentController {
  constructor(private readonly members: MembersService, private readonly payments: OrderPaymentService) {}

  @Post("payment-prepare")
  async prepare(@Headers("authorization") auth: string, @Headers("idempotency-key") id: string, @Body() body: unknown) {
    return this.payments.prepare(await this.members.pharmacyId(sessionToken(auth)), parseInput(orderIdempotencyKeyInput,id), parseInput(orderInput,body));
  }

  @Post("payment-confirm")
  async confirm(@Headers("authorization") auth: string, @Body() body: unknown) {
    const value = parseInput(z.object({orderId:z.uuid(), amount:z.number().int().positive(), paymentKey:z.string().min(1).max(200)}).strict(),body);
    return this.payments.confirm(await this.members.pharmacyId(sessionToken(auth)), value.orderId,value.amount,value.paymentKey);
  }
}
