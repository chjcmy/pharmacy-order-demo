export function isValidStock(stock: number): boolean {
  return Number.isSafeInteger(stock) && stock >= 0 && stock <= 10000;
}
