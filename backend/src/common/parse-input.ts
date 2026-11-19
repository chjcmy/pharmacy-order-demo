import { BadRequestException } from "@nestjs/common";
import type { ZodType } from "zod";

export function parseInput<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException(
      "입력 값을 확인해 주세요. 수량과 재고는 허용 범위의 정수여야 합니다.",
    );
  }
  return result.data;
}
