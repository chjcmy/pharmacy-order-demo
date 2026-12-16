import type { PharmacyCoordinates } from "../../../domain/pharmacy-coordinates";

export type PharmacySearchResponseDto = {
  id: string;
  name: string;
  address: string;
  coordinates: PharmacyCoordinates | null;
}[];
