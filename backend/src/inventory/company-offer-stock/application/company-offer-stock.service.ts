import { Injectable } from "@nestjs/common";
import { PostgresInventoryRepository } from "../../persistence/postgres-inventory.repository";

@Injectable()
export class CompanyOfferStockService {
  constructor(private readonly inventory: PostgresInventoryRepository) {}

  async setCompanyOfferAvailability(companyId: string, offerId: string, salesPaused: boolean) {
    await this.inventory.setCompanyOfferSalesPaused(companyId, offerId, salesPaused);
    return this.inventory.companyInventories(companyId);
  }

  async addCompanyOfferStock(companyId: string, offerId: string, expectedStock: number, quantity: number) {
    await this.inventory.addCompanyOfferStock(companyId, offerId, expectedStock, quantity);
    return this.inventory.companyInventories(companyId);
  }
}
