import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { INVENTORY_USE_CASES, type InventoryUseCases } from "../../application/inventory-use-cases";
import { demoStockInput } from "./dto/demo-stock-request.dto";
import type { InventoryListResponseDto, InventoryResponseDto } from "../../shared/presentation/dto/inventory-response.dto";

@Controller()
export class InventoryController {
  constructor(
    @Inject(INVENTORY_USE_CASES)
    private readonly store: Pick<InventoryUseCases, "inventories" | "setDemoStock">,
  ) {}

  @Get("inventory")
  inventory(): InventoryListResponseDto | Promise<InventoryListResponseDto> {
    return this.store.inventories();
  }

  @Post("demo/inventory/:id")
  setStock(@Param("id") id: string, @Body() body: unknown): InventoryResponseDto | Promise<InventoryResponseDto> {
    if (process.env.NODE_ENV === "production") throw new NotFoundException();
    return this.store.setDemoStock(id, parseInput(demoStockInput, body).stock);
  }
}
