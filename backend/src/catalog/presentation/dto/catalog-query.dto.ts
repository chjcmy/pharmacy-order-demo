import { BadRequestException, ValidationPipe, type ArgumentMetadata, type ValidationError } from "@nestjs/common";
import { Transform } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, MinLength } from "class-validator";
import { drugProductSearchCategories, type DrugProductSearchCategory } from "../../domain/drug-product-search-category";

function trimQueryString({ value }: { value: unknown }) {
  return typeof value === "string" ? value.trim() : value;
}

export class DrugSearchQueryDto {
  @IsIn(drugProductSearchCategories, { message: "제품명 또는 주성분을 선택해 주세요." })
  category!: DrugProductSearchCategory;

  @Transform(trimQueryString)
  @IsString({ message: "검색어를 입력해 주세요." })
  @MinLength(1, { message: "검색어를 입력해 주세요." })
  @Matches(/^[\s\S]{0,100}$/, { message: "검색어를 100자 이내로 입력해 주세요." })
  q!: string;
}

function drugSearchError(errors: ValidationError[]) {
  const category = errors.find(({ property }) => property === "category")?.constraints;
  const query = errors.find(({ property }) => property === "q")?.constraints;
  const extraKeys = errors.filter(({ constraints }) => constraints?.whitelistValidation)
    .map(({ property }) => JSON.stringify(property));
  return new BadRequestException(
    category?.isIn ?? query?.isString ?? query?.minLength ?? query?.matches
      ?? (extraKeys.length ? `Unrecognized ${extraKeys.length === 1 ? "key" : "keys"}: ${extraKeys.join(", ")}`
        : "검색 조건을 확인해 주세요."),
  );
}

export class DrugSearchQueryPipe extends ValidationPipe {
  constructor(private readonly allowEmpty = false) {
    super({ transform: true, whitelist: true, forbidNonWhitelisted: true, exceptionFactory: drugSearchError });
  }

  override transform(value: unknown, metadata: ArgumentMetadata) {
    if (this.allowEmpty && value && typeof value === "object" && Object.keys(value).length === 0) {
      return Promise.resolve(Object.assign(new DrugSearchQueryDto(), { category: "productName", q: "" }));
    }
    return super.transform(value, metadata);
  }
}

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
