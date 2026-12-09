import { Injectable } from "@nestjs/common";
import { PostgresInventoryRepository } from "../../shared/persistence/postgres-inventory.repository";
import { CompanyOfferStockRepository } from "../persistence/company-offer-stock.repository";

@Injectable()
export class CompanyOfferStockService {
  constructor(
    private readonly inventory: PostgresInventoryRepository,
    private readonly stock: CompanyOfferStockRepository,
  ) {}

  async setCompanyOfferAvailability(companyId: string, offerId: string, salesPaused: boolean) {
    await this.stock.setCompanyOfferSalesPaused(companyId, offerId, salesPaused);
    return this.inventory.companyInventories(companyId);
  }

  async addCompanyOfferStock(companyId: string, offerId: string, expectedStock: number, quantity: number) {
    await this.stock.addCompanyOfferStock(companyId, offerId, expectedStock, quantity);
    return this.inventory.companyInventories(companyId);
  }
}
