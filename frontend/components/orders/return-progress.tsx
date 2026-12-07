import type { OrderReturn } from "../../types/api";
import { formatTime } from "../format-time";

export default function ReturnProgress({ item }: { item: OrderReturn }) {
  return (
    <div className="return-progress">
      <strong>{item.pickedUpAt ? "수거 완료" : item.carrier ? "수거 일정 등록" : "반품 요청 접수 · 일정 확인 중"}</strong>
      {item.carrier && <p>{item.carrier} · 수거 예정일 {item.pickupDate}</p>}
      {item.pickupReference && <p>배송사 예약 번호 {item.pickupReference}</p>}
      {item.pickedUpAt && <p>수거 확인 {formatTime(item.pickedUpAt, true)}</p>}
    </div>
  );
}
