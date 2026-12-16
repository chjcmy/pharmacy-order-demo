import { BadRequestException, Body, Controller, Header, Headers, HttpCode, Inject, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { MembersService } from "../../application/members.service";
import type { MemberResponseDto } from "../../shared/presentation/dto/member-response.dto";
import type { BusinessRegistration } from "../domain/business-registration";
import { BusinessRegistrationOcr } from "../integrations/business-registration-ocr";
import { NtsBusinessRegistration } from "../integrations/nts-business-registration";
import { memberSignupInput, multipartSignupFields } from "./dto/pharmacy-signup-request.dto";
import type { BusinessDocumentResponseDto } from "./dto/business-document-response.dto";

const documentSizeLimit = 5 * 1024 * 1024;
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
export class PharmacySignupController {
  constructor(
    @Inject(MembersService) private readonly members: MembersService,
    @Inject(BusinessRegistrationOcr) private readonly ocr: BusinessRegistrationOcr,
    @Inject(NtsBusinessRegistration) private readonly nts: NtsBusinessRegistration,
  ) {}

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
}
