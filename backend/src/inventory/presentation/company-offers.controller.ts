import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { parseInput } from "../../common/parse-input";
import { MembersService } from "../../members/application/members.service";
import { sessionToken } from "../../members/presentation/session-token";
import { offerPhotoContentType, offerPhotoMaxBytes } from "../domain/offer-photo";
import { PostgresInventoryRepository } from "../infrastructure/postgres-inventory.repository";
import {
  companyOfferAvailabilityInput, companyOfferPhotoInput, companyOfferPriceInput, companyOfferStockInput, registerCompanyOfferInput,
} from "./dto/company-offer-request.dto";
import type { CompanyProductsResponseDto, InventoryListResponseDto, RegisterCompanyOfferResponseDto } from "./dto/inventory-response.dto";

@Controller("members")
export class CompanyOffersController {
  constructor(
    private readonly members: MembersService,
    private readonly inventory: PostgresInventoryRepository,
  ) {}

  @Get("company-offers")
  @Header("Cache-Control", "no-store")
  async companyOffers(@Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    return this.inventory.companyInventories(await this.members.companyId(sessionToken(authorization)));
  }

  @Get("company-products")
  @Header("Cache-Control", "no-store")
  async companyProducts(@Headers("authorization") authorization?: string): Promise<CompanyProductsResponseDto> {
    return this.inventory.companyProducts(await this.members.companyId(sessionToken(authorization)));
  }

  @Post("company-offers")
  @Header("Cache-Control", "no-store")
  async registerCompanyOffer(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<RegisterCompanyOfferResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const input = registerCompanyOfferInput.safeParse(body);
    if (!input.success) throw new BadRequestException("허가 품목, 포장 단위, 초기 재고를 확인해 주세요.");
    const result = await this.inventory.registerCompanyOffer(companyId, input.data);
    return { created: result.created, items: await this.inventory.companyInventories(companyId) };
  }

  @Post("company-offer-availability")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async setCompanyOfferAvailability(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { offerId, salesPaused } = parseInput(companyOfferAvailabilityInput, body);
    await this.inventory.setCompanyOfferSalesPaused(companyId, offerId, salesPaused);
    return this.inventory.companyInventories(companyId);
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
    await this.inventory.setCompanyOfferPhoto(companyId, offerId, contentType, photo.buffer);
    return this.inventory.companyInventories(companyId);
  }

  @Post("company-offer-price")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async setCompanyOfferPrice(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { offerId, unitPriceKrw } = parseInput(companyOfferPriceInput, body);
    await this.inventory.setCompanyOfferPrice(companyId, offerId, unitPriceKrw);
    return this.inventory.companyInventories(companyId);
  }

  @Post("company-offer-stock")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async addCompanyOfferStock(@Body() body: unknown,
    @Headers("authorization") authorization?: string): Promise<InventoryListResponseDto> {
    const companyId = await this.members.companyId(sessionToken(authorization));
    const { offerId, expectedStock, quantity } = parseInput(companyOfferStockInput, body);
    await this.inventory.addCompanyOfferStock(companyId, offerId, expectedStock, quantity);
    return this.inventory.companyInventories(companyId);
  }
}
