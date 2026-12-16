import { Injectable, Module, type OnApplicationShutdown } from "@nestjs/common";
import { DataSource } from "typeorm";
import { createDataSource } from "./data-source";

@Injectable()
class DatabaseShutdown implements OnApplicationShutdown {
  constructor(private readonly db: DataSource) {}

  async onApplicationShutdown() {
    if (this.db.isInitialized) await this.db.destroy();
  }
}

@Module({
  providers: [
    { provide: DataSource, useFactory: () => createDataSource().initialize() },
    DatabaseShutdown,
  ],
  exports: [DataSource],
})
export class DatabaseModule {}
