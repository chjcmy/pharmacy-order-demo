import type { PharmacyCoordinates } from "../../domain/pharmacy-coordinates";

export const PHARMACY_GEOCODER = Symbol("PHARMACY_GEOCODER");

export interface PharmacyGeocoder {
  geocode(address: string): Promise<PharmacyCoordinates | null>;
}
