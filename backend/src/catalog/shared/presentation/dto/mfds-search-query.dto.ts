import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { Transform } from "class-transformer";
import { IsInt, IsOptional, IsString, Matches, Max, Min, MinLength } from "class-validator";
import { trimQueryString } from "./trim-query-string";

export class MfdsSearchQueryDto {
  @Transform(trimQueryString)
  @IsString()
  @MinLength(1)
  @Matches(/^[\s\S]{0,100}$/)
  itemName!: string;

  @Transform(trimQueryString)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @Matches(/^[\s\S]{0,100}$/)
  entpName?: string;

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(10_000)
  pageNo = 1;

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  numOfRows = 20;
}

export const mfdsSearchQueryPipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
  transformOptions: { exposeDefaultValues: true },
  exceptionFactory: () => new BadRequestException("품목명과 조회 페이지 값을 확인해 주세요."),
});
