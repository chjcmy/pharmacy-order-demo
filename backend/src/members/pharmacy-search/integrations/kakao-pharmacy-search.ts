import { pharmacyCoordinates } from "../../domain/pharmacy-coordinates";
import type { PharmacyGeocoder } from "../application/pharmacy-geocoder";
import { BadGatewayException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";

const searchResponse = z.object({
  documents: z.array(z.object({
    id: z.string(),
    place_name: z.string().trim().min(1).max(100),
    road_address_name: z.string(),
    address_name: z.string(),
    x: z.string().optional(),
    y: z.string().optional(),
  })),
});

function parseCoordinates(place: { x?: string; y?: string }) {
  if (!place.x?.trim() || !place.y?.trim()) return null;
  const parsed = pharmacyCoordinates.safeParse({ latitude: Number(place.y), longitude: Number(place.x) });
  return parsed.success ? parsed.data : null;
}

const addressResponse = z.object({
  documents: z.array(z.object({
    address_type: z.string(),
    x: z.string().optional(),
    y: z.string().optional(),
  })),
});

@Injectable()
export class KakaoPharmacySearch implements PharmacyGeocoder {
  async geocode(address: string) {
    const apiKey = process.env.KAKAO_REST_API_KEY?.trim();
    if (!apiKey) return null;
    const url = new URL("https://dapi.kakao.com/v2/local/search/address.json");
    url.search = new URLSearchParams({ query: address }).toString();
    try {
      const response = await fetch(url, {
        headers: { Authorization: `KakaoAK ${apiKey}` },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return null;
      const { documents } = addressResponse.parse(await response.json());
      const matches = documents.filter(({ address_type }) =>
        address_type === "ROAD_ADDR" || address_type === "REGION_ADDR");
      // An ambiguous address needs confirmation before a location can be stored.
      if (matches.length !== 1) return null;
      return parseCoordinates(matches[0]);
    } catch {
      return null;
    }
  }

  async search(query: string) {
    const apiKey = process.env.KAKAO_REST_API_KEY?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException("약국 검색을 사용할 수 없습니다. 주소를 직접 입력해 주세요.");
    }

    const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
    url.search = new URLSearchParams({ query, category_group_code: "PM9", size: "10" }).toString();
    try {
      const response = await fetch(url, {
        headers: { Authorization: `KakaoAK ${apiKey}` },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const { documents } = searchResponse.parse(await response.json());
        return documents
          .map((place) => ({
            id: place.id,
            name: place.place_name,
            address: place.road_address_name.trim() || place.address_name.trim(),
            coordinates: parseCoordinates(place),
          }))
          .filter(({ address }) => address.length > 0 && address.length <= 250);
      }
    } catch {
      // The user can continue signup with a manually entered address.
    }
    throw new BadGatewayException("약국을 검색하지 못했습니다. 다시 검색하거나 주소를 직접 입력해 주세요.");
  }
}
