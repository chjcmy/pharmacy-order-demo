import { Body, Controller, Get, Inject, Param, Post } from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "../../common/parse-input";
import { INVENTORY_USE_CASES, type InventoryUseCases } from "../application/inventory-use-cases";

const stockInput = z.object({ stock: z.number().int().min(0).max(10000) }).strict();

@Controller()
export class InventoryController {
  constructor(
    @Inject(INVENTORY_USE_CASES)
    private readonly store: Pick<InventoryUseCases, "inventories" | "setDemoStock">,
  ) {}

  @Get("inventory")
  inventory() {
    return this.store.inventories();
  }

  @Post("demo/inventory/:id")
  setStock(@Param("id") id: string, @Body() body: unknown) {
    return this.store.setDemoStock(id, parseInput(stockInput, body).stock);
  }
}
