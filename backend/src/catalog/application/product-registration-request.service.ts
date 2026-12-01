import { Injectable, InternalServerErrorException } from "@nestjs/common";
import { ProductRegistrationRequestRepository } from "../infrastructure/product-registration-request.repository";

@Injectable()
export class ProductRegistrationRequestService {
  constructor(private readonly requests: ProductRegistrationRequestRepository) {}

  list() {
    return this.requests.list();
  }

  async create(pharmacyMemberId: string, itemCode: string): Promise<void> {
    const inserted = await this.requests.create(pharmacyMemberId, itemCode);
    if (inserted !== 1) {
      throw new InternalServerErrorException("등록 요청을 저장하지 못했습니다.");
    }
  }
}
