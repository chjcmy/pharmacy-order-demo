const won = new Intl.NumberFormat("ko-KR");

export function formatWon(amount: number) {
  return `${won.format(amount)}원`;
}
