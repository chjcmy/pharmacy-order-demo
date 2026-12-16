import { Injectable, Logger } from "@nestjs/common";
import { OfferPriceStreamService } from "../../company-offer-prices/application/offer-price-stream.service";
import { StockChanged, type StockChange } from "../../shared/application/stock-changed.decorator";
import { PostgresInventoryRepository } from "../../shared/persistence/postgres-inventory.repository";
import { CompanyOfferStockRepository } from "../persistence/company-offer-stock.repository";

@Injectable()
export class CompanyOfferStockService {
  private readonly logger = new Logger(CompanyOfferStockService.name);

  constructor(
    private readonly inventory: PostgresInventoryRepository,
    private readonly stock: CompanyOfferStockRepository,
    private readonly offerStream: OfferPriceStreamService,
  ) {}

  async setCompanyOfferAvailability(companyId: string, offerId: string, salesPaused: boolean) {
    await this.stock.setCompanyOfferSalesPaused(companyId, offerId, salesPaused);
    return this.inventory.companyInventories(companyId);
  }

  async addCompanyOfferStock(companyId: string, offerId: string, expectedStock: number, quantity: number) {
    const { response } = await this.addStockAndReadAvailability(companyId, offerId, expectedStock, quantity);
    return response;
  }

  @StockChanged()
  private async addStockAndReadAvailability(companyId: string, offerId: string, expectedStock: number, quantity: number) {
    await this.stock.addCompanyOfferStock(companyId, offerId, expectedStock, quantity);
    const response = await this.inventory.companyInventories(companyId);
    let stockChange: StockChange | null = null;
    try {
      const availableStock = await this.inventory.countAvailableStockUnits(offerId);
      stockChange = { offerId, availableStock };
    } catch (error) {
      this.logger.warn(`Post-commit stock lookup failed for offer ${offerId}: ${String(error)}`);
    }
    return { response, stockChange };
  }

  async onStockChanged(change: StockChange): Promise<void> {
    await this.offerStream.publishStock(change);
  }
}
