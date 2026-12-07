import { BadRequestException, ValidationPipe, type ArgumentMetadata, type ValidationError } from "@nestjs/common";
import { Transform } from "class-transformer";
import { IsIn, IsString, Matches, MinLength } from "class-validator";
import { trimQueryString } from "../../../shared/presentation/dto/trim-query-string";
import { drugProductSearchCategories, type DrugProductSearchCategory } from "../../domain/drug-product-search-category";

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
