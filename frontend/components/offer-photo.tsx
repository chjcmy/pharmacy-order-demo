"use client";

import { ImageOff } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import type { Inventory } from "../types/api";

export default function OfferPhoto({ offer, size }: { offer: Inventory; size: number }) {
  const [failedSrc, setFailedSrc] = useState<string>();
  if (!offer.photoVersion) return null;
  const src = `/api/inventory/offers/${encodeURIComponent(offer.id)}/photo?v=${encodeURIComponent(offer.photoVersion)}`;
  if (failedSrc === src) {
    return (
      <span className="offer-photo offer-photo-fallback" style={{ width: size, height: size }}
        role="img" aria-label={`${offer.name} 포장 사진을 불러오지 못했어요`} title="포장 사진을 불러오지 못했어요">
        <ImageOff size={20} aria-hidden="true" />
      </span>
    );
  }
  return (
    <Image
      src={src}
      alt={`${offer.name} 포장 사진`}
      width={size}
      height={size}
      className="offer-photo"
      unoptimized
      onError={() => setFailedSrc(src)}
    />
  );
}
