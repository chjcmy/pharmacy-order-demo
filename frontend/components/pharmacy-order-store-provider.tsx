"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createPharmacyOrderStore } from "../stores/pharmacy-order-store";

type Store = ReturnType<typeof createPharmacyOrderStore>;
const PharmacyOrderStoreContext = createContext<Store | null>(null);

export function PharmacyOrderStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createPharmacyOrderStore);
  return <PharmacyOrderStoreContext.Provider value={store}>{children}</PharmacyOrderStoreContext.Provider>;
}

export function usePharmacyOrderStore<T>(selector: (state: ReturnType<Store["getState"]>) => T) {
  const store = useContext(PharmacyOrderStoreContext);
  if (!store) throw new Error("PharmacyOrderStoreProvider is required.");
  return useStore(store, selector);
}
