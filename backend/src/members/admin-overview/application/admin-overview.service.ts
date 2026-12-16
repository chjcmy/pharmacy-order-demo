import { Inject, Injectable } from "@nestjs/common";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../../../orders/application/orders.service";
import { MembersRepository } from "../../persistence/members.repository";

@Injectable()
export class AdminOverviewService {
  constructor(
    private readonly members: MembersRepository,
    @Inject(ORDERS_USE_CASES) private readonly orders: Pick<OrdersUseCases, "recentOrders">,
  ) {}

  async overview() {
    const [counts, orders] = await Promise.all([this.members.accountCounts(), this.orders.recentOrders()]);
    return { ...counts, orders };
  }
}
