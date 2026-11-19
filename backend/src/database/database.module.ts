import { Inject, Injectable, Module, type OnApplicationShutdown } from "@nestjs/common";
import type { Pool } from "pg";
import { createPostgresPool, POSTGRES_POOL } from "./postgres-pool";

@Injectable()
class DatabaseShutdown implements OnApplicationShutdown {
  constructor(@Inject(POSTGRES_POOL) private readonly pool: Pool) {}

  onApplicationShutdown() {
    return this.pool.end();
  }
}

@Module({
  providers: [{ provide: POSTGRES_POOL, useFactory: createPostgresPool }, DatabaseShutdown],
  exports: [POSTGRES_POOL],
})
export class DatabaseModule {}
