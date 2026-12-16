import { Injectable } from "@nestjs/common";
import { PostgresInventoryRepository } from "../../shared/persistence/postgres-inventory.repository";
import { CompanyOffersRepository } from "../persistence/company-offers.repository";
import type { SupplierOfferRegistration } from "../persistence/register-supplier-offer";

@Injectable()
export class CompanyOffersService {
  constructor(
    private readonly inventory: PostgresInventoryRepository,
    private readonly offers: CompanyOffersRepository,
  ) {}

  companyInventories(companyId: string) {
    return this.inventory.companyInventories(companyId);
  }

  companyProducts(companyId: string) {
    return this.offers.companyProducts(companyId);
  }

  async registerCompanyOffer(companyId: string, input: Omit<SupplierOfferRegistration, "supplier">) {
    const result = await this.offers.registerCompanyOffer(companyId, input);
    return { created: result.created, items: await this.inventory.companyInventories(companyId) };
  }

  async setCompanyOfferPhoto(companyId: string, offerId: string, contentType: string, photo: Buffer) {
    await this.offers.setCompanyOfferPhoto(companyId, offerId, contentType, photo);
    return this.inventory.companyInventories(companyId);
  }

  offerPhoto(id: string) {
    return this.offers.offerPhoto(id);
  }
}
