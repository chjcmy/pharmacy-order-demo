import { Body, Controller, Get, Header, Headers, Post, ValidationPipe } from "@nestjs/common";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { ProductRegistrationRequestService } from "../application/product-registration-request.service";
import { CreateProductRegistrationRequestDto } from "./dto/create-product-registration-request.dto";
import type { AdminProductRegistrationRequestsResponseDto } from "./dto/admin-product-registration-requests-response.dto";

@Controller("members")
export class ProductRegistrationRequestController {
  constructor(
    private readonly members: MembersService,
    private readonly registrationRequests: ProductRegistrationRequestService,
  ) {}

  @Get("admin-product-registration-requests")
  @Header("Cache-Control", "no-store")
  async list(@Headers("authorization") authorization?: string): Promise<AdminProductRegistrationRequestsResponseDto> {
    await this.members.requireAdmin(sessionToken(authorization));
    const rows = await this.registrationRequests.list();
    return {
      items: rows.map(({ lastRequestedAt, ...request }) => ({ ...request, lastRequestedAt: lastRequestedAt.toISOString() })),
    };
  }

  @Post("pharmacy-product-registration-requests")
  @Header("Cache-Control", "no-store")
  async create(
    @Body(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
    body: CreateProductRegistrationRequestDto,
    @Headers("authorization") authorization?: string,
  ): Promise<void> {
    const pharmacyMemberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.registrationRequests.create(pharmacyMemberId, body.itemCode);
  }
}
