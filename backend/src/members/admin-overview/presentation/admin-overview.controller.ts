import { Controller, Get, Header, Headers } from "@nestjs/common";
import { MembersService } from "../../application/members.service";
import { AdminOverviewService } from "../application/admin-overview.service";
import type { AdminOverviewResponseDto } from "./dto/admin-overview-response.dto";
import { sessionToken } from "../../member-auth/presentation/session-token";

@Controller("members")
export class AdminOverviewController {
  constructor(
    private readonly members: MembersService,
    private readonly admin: AdminOverviewService,
  ) {}

  @Get("admin-overview")
  @Header("Cache-Control", "no-store")
  async adminOverview(@Headers("authorization") authorization?: string): Promise<AdminOverviewResponseDto> {
    await this.members.requireAdmin(sessionToken(authorization));
    return this.admin.overview();
  }
}
