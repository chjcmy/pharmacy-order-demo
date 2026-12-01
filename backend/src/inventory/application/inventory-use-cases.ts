import { BadRequestException } from "@nestjs/common";
import type { Inventory } from "../../common/contracts";
import { isValidStock } from "../domain/stock";

export const INVENTORY_USE_CASES = Symbol("INVENTORY_USE_CASES");

type Result<T> = T | Promise<T>;

export type CompanyProduct = { itemCode: string; itemName: string; packageUnits: string[] };

export interface InventoryQueries {
  inventories(): Result<Inventory[]>;
  inventory(id: string): Result<Inventory>;
}

export interface InventoryUseCases extends InventoryQueries {
  setDemoStock(id: string, stock: number): Result<Inventory>;
}

export function inventoryUseCases(repository: InventoryUseCases): InventoryUseCases {
  return {
    inventories: () => repository.inventories(),
    inventory: (id) => repository.inventory(id),
    setDemoStock: (id, stock) => {
      if (!isValidStock(stock)) throw new BadRequestException("재고 값이 올바르지 않습니다.");
      return repository.setDemoStock(id, stock);
    },
  };
}
