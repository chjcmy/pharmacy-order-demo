import { Module } from "@nestjs/common";
import { AnalysisModule } from "./analysis/analysis.module";
import { CatalogModule } from "./catalog/catalog.module";
import { InventoryModule } from "./inventory/inventory.module";
import { MembersModule } from "./members/members.module";
import { OrdersModule } from "./orders/orders.module";

@Module({ imports: [OrdersModule, InventoryModule, AnalysisModule, MembersModule, CatalogModule] })
export class AppModule {}
