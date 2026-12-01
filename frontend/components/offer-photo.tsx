import Image from "next/image";
import type { Inventory } from "../types/api";

export default function OfferPhoto({ offer, size }: { offer: Inventory; size: number }) {
  if (!offer.photoVersion) return null;
  return (
    <Image
      src={`/api/inventory/offers/${encodeURIComponent(offer.id)}/photo?v=${encodeURIComponent(offer.photoVersion)}`}
      alt={`${offer.name} 포장 사진`}
      width={size}
      height={size}
      className="offer-photo"
      unoptimized
    />
  );
}
