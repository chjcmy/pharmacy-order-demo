import { Controller, Get, Header, Param, StreamableFile } from "@nestjs/common";
import { PostgresInventoryRepository } from "../infrastructure/postgres-inventory.repository";

@Controller("inventory/offers")
export class OfferPhotoController {
  constructor(private readonly inventory: PostgresInventoryRepository) {}

  @Get(":id/photo")
  @Header("Cache-Control", "public, no-cache")
  @Header("X-Content-Type-Options", "nosniff")
  async offerPhoto(@Param("id") id: string) {
    const { contentType, contents } = await this.inventory.offerPhoto(id);
    return new StreamableFile(contents, { type: contentType });
  }
}
