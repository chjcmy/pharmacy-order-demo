import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import type { Inventory } from "../../../common/contracts";
import { inTransaction } from "../../../database/transaction";
import { PostgresInventoryRepository, toInventory } from "../../shared/persistence/postgres-inventory.repository";

@Injectable()
export class SupplierInventoryRepository {
  constructor(private readonly db: DataSource, private readonly inventory: PostgresInventoryRepository) {}

  async setDemoStock(id: string, stock: number): Promise<Inventory> {
    return inTransaction(this.db, async (client) => {
      const offer = await this.inventory.findOffer(id, client);
      const updatedAt = new Date().toISOString();
      await this.inventory.changeStock(client, offer, stock, "DEMO_STOCK_SET", updatedAt);
      return { ...toInventory(offer), stock, updatedAt };
    });
  }
}
