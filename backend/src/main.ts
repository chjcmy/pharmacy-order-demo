import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { Pool } from "pg";
import { appMigrations } from "./app-migrations";
import { AppModule } from "./app.module";
import { migrate } from "./database/migrate";
import { POSTGRES_POOL } from "./database/postgres-pool";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  try {
    await migrate(app.get<Pool>(POSTGRES_POOL), appMigrations);
    await app.listen(Number(process.env.PORT || 4100), "127.0.0.1");
  } catch (error) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
