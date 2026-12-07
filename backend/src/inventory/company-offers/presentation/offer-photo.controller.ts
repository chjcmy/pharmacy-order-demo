import { Controller, Get, Header, Param, StreamableFile } from "@nestjs/common";
import { CompanyOffersService } from "../application/company-offers.service";

@Controller("inventory/offers")
export class OfferPhotoController {
  constructor(private readonly offers: CompanyOffersService) {}

  @Get(":id/photo")
  @Header("Cache-Control", "public, no-cache")
  @Header("X-Content-Type-Options", "nosniff")
  async offerPhoto(@Param("id") id: string) {
    const { contentType, contents } = await this.offers.offerPhoto(id);
    return new StreamableFile(contents, { type: contentType });
  }
}
