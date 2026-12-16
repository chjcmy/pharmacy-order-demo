import { Injectable, NotFoundException } from "@nestjs/common";
import { ProductInterestRepository } from "../persistence/product-interest.repository";

@Injectable()
export class ProductInterestService {
  constructor(private readonly repository: ProductInterestRepository) {}

  list(days: number) {
    return this.repository.list(days);
  }

  async record(pharmacyMemberId: string, itemCode: string): Promise<void> {
    if (!await this.repository.record(pharmacyMemberId, itemCode)) {
      throw new NotFoundException("해당 허가 품목을 찾을 수 없습니다.");
    }
  }
}
