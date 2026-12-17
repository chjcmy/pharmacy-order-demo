"use client";

import { useEffect } from "react";

export function useOfferPriceStream(
    offerIdsQuery: string, 
    onPrice: (offerId: string, 
    price: number | null
  ) => void, onStock: (offerId: string, stock: number) => void) {
  useEffect(() => {
    if (!offerIdsQuery) return;
    const offerIds = new Set(offerIdsQuery.split(","));
    const params = new URLSearchParams({ offerIds: offerIdsQuery });
    const stream = new EventSource(`/api/members/pharmacy-offer-prices?${params}`);

    function receivePrice(event: MessageEvent<string>) {
      let price: unknown;
      try {
        price = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!price || typeof price !== "object" || !("offerId" in price) || !("unitPriceKrw" in price)) return;
      const { offerId, unitPriceKrw } = price;
      if (typeof offerId !== "string" || !offerIds.has(offerId)) return;
      if (unitPriceKrw !== null &&
        (typeof unitPriceKrw !== "number" || !Number.isSafeInteger(unitPriceKrw) || unitPriceKrw < 1)) return;
      onPrice(offerId, unitPriceKrw);
    }

    stream.addEventListener("offer-price", receivePrice);

    function receiveStock(event: MessageEvent<string>) {
      let stock: unknown;
      try {
        stock = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!stock || typeof stock !== "object" || !("offerId" in stock) || !("availableStock" in stock)) return;
      const { offerId, availableStock } = stock;
      if (typeof offerId !== "string" || !offerIds.has(offerId)) return;
      if (typeof availableStock !== "number" || !Number.isSafeInteger(availableStock)) return;
      onStock(offerId, availableStock);
    }

    stream.addEventListener("offer-stock", receiveStock);

    return () => {
      stream.removeEventListener("offer-price", receivePrice);
      stream.removeEventListener("offer-stock", receiveStock);
      stream.close();
    };
  }, [offerIdsQuery, onPrice, onStock]);
}
