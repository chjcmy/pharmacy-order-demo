import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { offerPhotoContentType, offerPhotoMaxBytes } from "../domain/offer-photo";
import { CompanyOffersService } from "../application/company-offers.service";
import { companyOfferPhotoInput, registerCompanyOfferInput } from "./dto/company-offer-request.dto";
import type { InventoryListResponseDto } from "../../shared/presentation/dto/inventory-response.dto";
import type { CompanyProductsResponseDto, RegisterCompanyOfferResponseDto } from "./dto/company-offer-response.dto";

@Controller("members")
export class CompanyOffersController {
  constructor(
    private readonly members: MembersService,
    private readonly offers: CompanyOffersService,
  ) {}

  @Get("company-offers")
  @Header("Cache-Control", "no-store")
  async companyOffers(@Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    return this.offers.companyInventories(await this.members.companyId(sessionToken(authorization)));
  }

  @Get("company-products")
  @Header("Cache-Control", "no-store")
  async companyProducts(@Headers("authorization") authorization?: string): Promise<CompanyProductsResponseDto> {
    return this.offers.companyProducts(await this.members.companyId(sessionToken(authorization)));
  }

  @Post("company-offers")
  @Header("Cache-Control", "no-store")
  async registerCompanyOffer(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<RegisterCompanyOfferResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const input = registerCompanyOfferInput.safeParse(body);
    if (!input.success) throw new BadRequestException("허가 품목, 포장 단위, 초기 재고와 포장당 단가(1~2,147,483,647원)를 확인해 주세요.");
    return this.offers.registerCompanyOffer(companyId, input.data);
  }

  @Post("company-offer-photo")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(FileInterceptor("photo", { limits: { fileSize: offerPhotoMaxBytes, files: 1, fields: 1, fieldSize: 512 } }))
  async setCompanyOfferPhoto(@Body() body: unknown, @UploadedFile() photo: { buffer: Buffer } | undefined,
    @Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { offerId } = parseInput(companyOfferPhotoInput, body);
    const contentType = photo && offerPhotoContentType(photo.buffer);
    if (!photo || !contentType) throw new BadRequestException("JPG, PNG 또는 WebP 사진을 선택해 주세요.");
    return this.offers.setCompanyOfferPhoto(companyId, offerId, contentType, photo.buffer);
  }
}
