import { Logger } from "@nestjs/common";

export type StockChange = {
  offerId: string;
  availableStock: number;
};

type StockChangeHandler = {
  onStockChanged(change: StockChange): Promise<void>;
};

const logger = new Logger("StockChanged");

export function StockChanged() {
  return function <Args extends unknown[], Result extends { stockChange: StockChange | null }>(
    _target: StockChangeHandler,
    _key: string | symbol,
    descriptor: TypedPropertyDescriptor<(this: StockChangeHandler, ...args: Args) => Promise<Result>>,
  ): void {
    const method = descriptor.value!;
    descriptor.value = async function (...args: Args): Promise<Result> {
      const result = await method.apply(this, args);
      if (result.stockChange) {
        try {
          await this.onStockChanged(result.stockChange);
        } catch (error) {
          logger.warn(`Stock notification failed for offer ${result.stockChange.offerId}: ${String(error)}`);
        }
      }
      return result;
    };
  };
}
