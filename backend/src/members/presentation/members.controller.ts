import { pharmacyCoordinates } from "../domain/pharmacy-coordinates";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Inject,
  Post,
  Query,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { z } from "zod";
import { MembersService } from "../application/members.service";
import { KakaoPharmacySearch } from "../infrastructure/kakao-pharmacy-search";
import { businessRegistration, type BusinessRegistration } from "../domain/business-registration";
import { BusinessRegistrationOcr } from "../infrastructure/business-registration-ocr";
import { NtsBusinessRegistration } from "../infrastructure/nts-business-registration";
import { PostgresInventoryRepository } from "../../inventory/infrastructure/postgres-inventory.repository";
import { ORDERS_USE_CASES, type OrdersUseCases } from "../../orders/application/orders.service";
import { orderInput } from "../../orders/presentation/order-input";
import { parseInput } from "../../common/parse-input";
import { PostgresOrderRepository } from "../../orders/infrastructure/postgres-order.repository";
import { MembersRepository } from "../infrastructure/members.repository";

const credentials = z.object({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(128),
});
const registration = credentials.extend({
  pharmacyName: z.string().trim().min(1).max(100),
  pharmacyAddress: z.string().trim().min(1).max(250),
  business: businessRegistration,
  pharmacyCoordinates: pharmacyCoordinates.optional(),
}).strict();
const loginInput = credentials.extend({ accountType: z.enum(["pharmacy", "company", "admin"]).default("pharmacy") }).strict();
const pharmacyQuery = z.string().trim().min(1).max(100);
const documentSizeLimit = 5 * 1024 * 1024;
const pharmacyStockInput = z.object({
  productId: z.string().regex(/^[1-9][0-9]{0,18}$/).refine((id) => id.length < 19 || id <= "9223372036854775807"),
  expectedStock: z.number().int().min(0).max(2147483647),
  stock: z.number().int().min(0).max(2147483647),
}).strict();
const companyOfferInput = z.object({
  itemCode: z.string().trim().regex(/^\d{9}$/),
  specification: z.string().trim().min(1),
  stock: z.number().int().min(0).max(2147483647),
}).strict();

function parseMemberInput<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException("이메일과 8~128자 비밀번호를 확인하세요. 가입 시 약국명과 주소가 필요합니다.");
  }
  return result.data;
}

function sessionToken(authorization?: string) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? "")?.[1];
  if (!token) throw new UnauthorizedException("로그인이 필요합니다.");
  return token;
}

function businessPdf(file?: { buffer: Buffer }) {
  if (file?.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new BadRequestException("사업자등록증 PDF를 선택해 주세요.");
  }
  return file.buffer;
}

function isDemoSignup(email: string, business: BusinessRegistration) {
  const demoEmail = process.env.DEMO_SIGNUP_EMAIL?.trim().toLowerCase();
  return process.env.NODE_ENV !== "production" &&
    demoEmail?.endsWith("@example.test") === true &&
    email === demoEmail &&
    business.registrationNumber === "0000000000" &&
    business.openingDate === "2025-03-17" &&
    business.representativeName === "홍길동";
}

@Controller("members")
export class MembersController {
  constructor(
    @Inject(MembersService) private readonly members: MembersService,
    @Inject(KakaoPharmacySearch) private readonly pharmacies: KakaoPharmacySearch,
    @Inject(BusinessRegistrationOcr) private readonly ocr: BusinessRegistrationOcr,
    @Inject(NtsBusinessRegistration) private readonly nts: NtsBusinessRegistration,
    private readonly inventory: PostgresInventoryRepository,
    private readonly orders: PostgresOrderRepository,
    @Inject(ORDERS_USE_CASES) private readonly orderService: OrdersUseCases,
    private readonly repository: MembersRepository,
  ) {}

  @Get("pharmacies")
  @Header("Cache-Control", "no-store")
  searchPharmacies(@Query("query") query: unknown) {
    const result = pharmacyQuery.safeParse(query);
    if (!result.success) throw new BadRequestException("검색할 약국 이름을 입력해 주세요.");
    return this.pharmacies.search(result.data);
  }

  @Post("business-document")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(FileInterceptor("document", { limits: { fileSize: documentSizeLimit, files: 1, fields: 0 } }))
  readBusinessDocument(@UploadedFile() file?: { buffer: Buffer }) {
    return this.ocr.read(businessPdf(file));
  }

  @Post("signup")
  @UseInterceptors(FileInterceptor("document", { limits: { fileSize: documentSizeLimit, files: 1, fields: 1, fieldSize: 4096 } }))
  async signup(@Body() body: unknown, @UploadedFile() file?: { buffer: Buffer }, @Headers("content-type") contentType?: string) {
    let input = body;
    if (contentType?.startsWith("multipart/form-data;")) {
      const fields = z.object({ registration: z.string() }).strict().safeParse(body);
      try {
        input = fields.success ? JSON.parse(fields.data.registration) : null;
      } catch {
        input = null;
      }
    }
    const parsed = registration.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException("약국 정보, 사업자등록번호, 개업일, 대표자 성명과 로그인 정보를 확인해 주세요.");
    }
    const { email, password, pharmacyName, pharmacyAddress, business, pharmacyCoordinates } = parsed.data;
    const document = file ? businessPdf(file) : undefined;
    if (!isDemoSignup(email, business)) await this.nts.verify(business);
    return this.members.signup(email, password, pharmacyName, pharmacyAddress, document, pharmacyCoordinates);
  }

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  login(@Body() body: unknown) {
    const { email, password, accountType } = parseMemberInput(loginInput, body);
    return this.members.login(email, password, accountType);
  }

  @Post("demo-login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  demoLogin(@Query("accountType") accountType: unknown) {
    const parsed = z.enum(["pharmacy", "company"]).default("pharmacy").safeParse(accountType);
    if (!parsed.success) throw new BadRequestException("계정 유형을 확인해 주세요.");
    return this.members.loginDemo(parsed.data);
  }

  @Get("me")
  @Header("Cache-Control", "no-store")
  me(@Headers("authorization") authorization?: string) {
    return this.members.me(sessionToken(authorization));
  }

  @Get("admin-overview")
  @Header("Cache-Control", "no-store")
  async adminOverview(@Headers("authorization") authorization?: string) {
    const member = await this.members.me(sessionToken(authorization));
    if (member.accountType !== "admin") throw new ForbiddenException("관리자 계정으로 로그인해 주세요.");
    const [counts, orders] = await Promise.all([this.repository.accountCounts(), this.orders.orders()]);
    return { ...counts, orders };
  }

  @Post("pharmacy-orders")
  async createPharmacyOrder(
    @Body() body: unknown,
    @Headers("authorization") authorization?: string,
    @Headers("idempotency-key") key?: string,
  ) {
    const memberId = await this.pharmacyId(authorization);
    return this.orderService.createOrder(parseInput(orderInput, body), parseInput(z.uuid(), key), memberId);
  }

  @Get("pharmacy-inventory")
  @Header("Cache-Control", "no-store")
  async pharmacyInventory(@Headers("authorization") authorization?: string, @Query("orderId") orderId?: string) {
    const memberId = await this.pharmacyId(authorization);
    return this.orders.pharmacyInventory(memberId, orderId === undefined ? undefined : parseInput(z.uuid(), orderId));
  }

  @Post("pharmacy-receive-order")
  @HttpCode(200)
  async receivePharmacyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string) {
    const memberId = await this.pharmacyId(authorization);
    const { orderId } = parseInput(z.object({ orderId: z.uuid() }).strict(), body);
    return this.orders.receivePharmacyOrder(memberId, orderId);
  }

  @Post("pharmacy-stock")
  @HttpCode(200)
  async updatePharmacyStock(@Body() body: unknown, @Headers("authorization") authorization?: string) {
    const memberId = await this.pharmacyId(authorization);
    const { productId, expectedStock, stock } = parseInput(pharmacyStockInput, body);
    return this.orders.updatePharmacyStock(memberId, productId, expectedStock, stock);
  }

  private async pharmacyId(authorization?: string) {
    const member = await this.members.me(sessionToken(authorization));
    if (member.accountType !== "pharmacy") throw new ForbiddenException("약국 계정으로 로그인해 주세요.");
    return member.id;
  }

  @Get("company-offers")
  @Header("Cache-Control", "no-store")
  async companyOffers(@Headers("authorization") authorization?: string) {
    return this.inventory.companyInventories(await this.companyId(authorization));
  }

  @Get("company-products")
  @Header("Cache-Control", "no-store")
  async companyProducts(@Headers("authorization") authorization?: string) {
    return this.inventory.companyProducts(await this.companyId(authorization));
  }

  @Post("company-offers")
  @Header("Cache-Control", "no-store")
  async registerCompanyOffer(@Body() body: unknown, @Headers("authorization") authorization?: string) {
    const companyId = await this.companyId(authorization);
    const input = companyOfferInput.safeParse(body);
    if (!input.success) throw new BadRequestException("허가 품목, 포장 단위, 초기 재고를 확인해 주세요.");
    const result = await this.inventory.registerCompanyOffer(companyId, input.data);
    return { created: result.created, items: await this.inventory.companyInventories(companyId) };
  }

  private async companyId(authorization?: string) {
    const member = await this.members.me(sessionToken(authorization));
    if (member.accountType !== "company") throw new ForbiddenException("제약사 계정으로 로그인해 주세요.");
    return member.companyId;
  }

  @Get("company-orders")
  @Header("Cache-Control", "no-store")
  async companyOrders(@Headers("authorization") authorization?: string) {
    return this.orders.companyOrders(await this.companyId(authorization));
  }

  @Post("company-ship-order")
  @Header("Cache-Control", "no-store")
  async shipCompanyOrder(@Body() body: unknown, @Headers("authorization") authorization?: string) {
    const companyId = await this.companyId(authorization);
    const parsed = z.object({ orderId: z.uuid() }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException("주문 번호를 확인해 주세요.");
    return this.orders.shipCompanyOrder(companyId, parsed.data.orderId);
  }

  @Post("logout")
  @HttpCode(204)
  logout(@Headers("authorization") authorization?: string) {
    return this.members.logout(sessionToken(authorization));
  }
}
