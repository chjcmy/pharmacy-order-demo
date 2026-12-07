import { Matches } from "class-validator";

export class CreateProductRegistrationRequestDto {
  @Matches(/^\d{9}$/, { message: "품목코드는 9자리 숫자 문자열이어야 합니다." })
  itemCode!: string;
}
