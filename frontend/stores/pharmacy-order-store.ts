import { createStore } from "zustand/vanilla";
import type { DrugProduct, Inventory } from "../types/api";

export type DrugSearchCategory = "productName" | "mainIngredient";
export type DrugSearchResult = { items: DrugProduct[]; hasMore: boolean; source: "saved" | "MFDS" };
type SearchSnapshot = { category: DrugSearchCategory; query: string; result: DrugSearchResult; page: number };

export type CartLine = Pick<Inventory, "name" | "specification" | "supplier"> & {
  offerId: string;
  quantity: number;
  unitPriceKrw: number;
};

type PharmacyOrderState = {
  cart: CartLine[];
  draftProduct: DrugProduct | null;
  search: SearchSnapshot | null;
  inventory: Inventory[];
};

function initialState(): PharmacyOrderState {
  return {
    cart: [],
    draftProduct: null,
    search: null,
    inventory: [],
  };
}

type PharmacyOrderStore = PharmacyOrderState & {
  setCartLine: (line: CartLine) => void;
  removeCartLine: (offerId: string) => void;
  setDraftProduct: (product: DrugProduct | null) => void;
  setSearch: (search: SearchSnapshot | null) => void;
  setSearchPage: (page: number) => void;
  setInventory: (inventory: Inventory[]) => void;
  beginInventoryRefresh: () => (inventory: Inventory[]) => void;
  updateOfferPrice: (offerId: string, unitPriceKrw: number | null) => boolean;
  updateOfferStock: (offerId: string, availableStock: number) => boolean;
  reset: () => void;
};

export function createPharmacyOrderStore() {
  let pendingPrices: Map<string, number | null> | undefined;

  return createStore<PharmacyOrderStore>()((set, get) => ({
    ...initialState(),
    setCartLine: (line) => set(({ cart }) => ({
      cart: cart.some((entry) => entry.offerId === line.offerId)
        ? cart.map((entry) => entry.offerId === line.offerId ? line : entry)
        : [...cart, line],
    })),
    removeCartLine: (offerId) => set(({ cart }) => ({ cart: cart.filter((line) => line.offerId !== offerId) })),
    setDraftProduct: (draftProduct) => set({ draftProduct }),
    setSearch: (search) => set({ search }),
    setSearchPage: (page) => set((state) =>
      state.search ? { search: { ...state.search, page } } : state),
    setInventory: (inventory) => {
      pendingPrices = undefined;
      set({ inventory });
    },
    beginInventoryRefresh: () => {
      const receivedPrices = new Map<string, number | null>();
      pendingPrices = receivedPrices;
      return (inventory) => {
        if (pendingPrices !== receivedPrices) return;
        get().setInventory(inventory.map((offer) => {
          const unitPriceKrw = receivedPrices.get(offer.id);
          return unitPriceKrw === undefined ? offer : { ...offer, unitPriceKrw };
        }));
      };
    },
    updateOfferPrice: (offerId, unitPriceKrw) => {
      const inventory = get().inventory;
      const offer = inventory.find((entry) => entry.id === offerId);
      if (!offer) return false;
      pendingPrices?.set(offerId, unitPriceKrw);
      if (offer.unitPriceKrw === unitPriceKrw) return false;
      set({ inventory: inventory.map((entry) => entry === offer ? { ...entry, unitPriceKrw } : entry) });
      return true;
    },
    updateOfferStock: (offerId, availableStock) => {
      const inventory = get().inventory;
      const offer = inventory.find((entry) => entry.id === offerId);
      if (!offer) return false;
      if (offer.stock === availableStock) return false;
      set({ inventory: inventory.map((entry) => entry === offer ? { ...entry, stock:availableStock } : entry) });
      return true;
    },
    reset: () => {
      pendingPrices = undefined;
      set(initialState());
    },
  }));
}
