import { Controller, Get, Header, Headers } from "@nestjs/common";
import { PostgresOrderRepository } from "../../orders/infrastructure/postgres-order.repository";
import { MembersService } from "../application/members.service";
import { MembersRepository } from "../infrastructure/members.repository";
import type { AdminOverviewResponseDto } from "./dto/admin-overview-response.dto";
import { sessionToken } from "./session-token";

@Controller("members")
export class AdminOverviewController {
  constructor(
    private readonly members: MembersService,
    private readonly orders: PostgresOrderRepository,
    private readonly repository: MembersRepository,
  ) {}

  @Get("admin-overview")
  @Header("Cache-Control", "no-store")
  async adminOverview(@Headers("authorization") authorization?: string): Promise<AdminOverviewResponseDto> {
    await this.members.requireAdmin(sessionToken(authorization));
    const [counts, orders] = await Promise.all([this.repository.accountCounts(), this.orders.recentOrders()]);
    return { ...counts, orders };
  }
}
