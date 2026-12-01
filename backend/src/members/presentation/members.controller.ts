import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { ZodType } from "zod";
import { MembersService } from "../application/members.service";
import { KakaoPharmacySearch } from "../infrastructure/kakao-pharmacy-search";
import type { BusinessRegistration } from "../domain/business-registration";
import { BusinessRegistrationOcr } from "../infrastructure/business-registration-ocr";
import { NtsBusinessRegistration } from "../infrastructure/nts-business-registration";
import { sessionToken } from "./session-token";
import { demoLoginAccountType, memberLoginInput, memberSignupInput, multipartSignupFields } from "./dto/member-auth-request.dto";
import type { BusinessDocumentResponseDto, MemberResponseDto, MemberSessionResponseDto, PharmacySearchResponseDto } from "./dto/member-response.dto";
import { pharmacySearchQuery } from "./dto/pharmacy-search-request.dto";

const documentSizeLimit = 5 * 1024 * 1024;
function parseMemberInput<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException("이메일과 8~128자 비밀번호를 확인하세요. 가입 시 약국명과 주소가 필요합니다.");
  }
  return result.data;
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
  ) {}

  @Get("pharmacies")
  @Header("Cache-Control", "no-store")
  searchPharmacies(@Query("query") query: unknown): Promise<PharmacySearchResponseDto> {
    const result = pharmacySearchQuery.safeParse(query);
    if (!result.success) throw new BadRequestException("검색할 약국 이름을 입력해 주세요.");
    return this.pharmacies.search(result.data);
  }

  @Post("business-document")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(FileInterceptor("document", { limits: { fileSize: documentSizeLimit, files: 1, fields: 0 } }))
  readBusinessDocument(@UploadedFile() file?: { buffer: Buffer }): Promise<BusinessDocumentResponseDto> {
    return this.ocr.read(businessPdf(file));
  }

  @Post("signup")
  @UseInterceptors(FileInterceptor("document", { limits: { fileSize: documentSizeLimit, files: 1, fields: 1, fieldSize: 4096 } }))
  async signup(
    @Body() body: unknown,
    @UploadedFile() file?: { buffer: Buffer },
    @Headers("content-type") contentType?: string,
  ): Promise<MemberResponseDto> {
    let input = body;
    if (contentType?.startsWith("multipart/form-data;")) {
      const fields = multipartSignupFields.safeParse(body);
      try {
        input = fields.success ? JSON.parse(fields.data.registration) : null;
      } catch {
        input = null;
      }
    }
    const parsed = memberSignupInput.safeParse(input);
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
  login(@Body() body: unknown): Promise<MemberSessionResponseDto> {
    const { email, password, accountType } = parseMemberInput(memberLoginInput, body);
    return this.members.login(email, password, accountType);
  }

  @Post("demo-login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  demoLogin(@Query("accountType") accountType: unknown): Promise<MemberSessionResponseDto> {
    const parsed = demoLoginAccountType.safeParse(accountType);
    if (!parsed.success) throw new BadRequestException("계정 유형을 확인해 주세요.");
    return this.members.loginDemo(parsed.data);
  }

  @Get("me")
  @Header("Cache-Control", "no-store")
  me(@Headers("authorization") authorization?: string): Promise<MemberResponseDto> {
    return this.members.me(sessionToken(authorization));
  }

  @Post("logout")
  @HttpCode(204)
  logout(@Headers("authorization") authorization?: string) {
    return this.members.logout(sessionToken(authorization));
  }
}
