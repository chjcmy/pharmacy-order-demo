import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { createClient } from "redis";

@Injectable()
export class RedisConnection implements OnModuleInit, OnModuleDestroy {
  readonly client: ReturnType<typeof createClient> | null;
  private readonly logger = new Logger(RedisConnection.name);
  private warned = false;

  constructor() {
    const url = process.env.REDIS_URL?.trim();
    this.client = url ? createClient({
      url,
      name: "onyu-backend",
      disableOfflineQueue: true,
      socket: { connectTimeout: 2_000 },
    }) : null;
    this.client?.on("ready", () => {
      this.warned = false;
      this.logger.log("Redis에 연결했습니다.");
    });
    this.client?.on("error", () => this.warnUnavailable());
  }

  onModuleInit(): void {
    void this.client?.connect().catch(() => this.warnUnavailable());
  }

  onModuleDestroy(): void {
    if (this.client?.isOpen) this.client.destroy();
  }

  private warnUnavailable() {
    if (this.warned) return;
    this.warned = true;
    this.logger.warn("Redis에 연결할 수 없습니다. REDIS_URL과 네트워크 연결을 확인해 주세요.");
  }
}
