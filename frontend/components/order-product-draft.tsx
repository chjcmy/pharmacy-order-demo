"use client";

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { DrugProduct } from "../types/api";

export type DrugSearchCategory = "productName" | "mainIngredient";
export type DrugSearchResult = { items: DrugProduct[]; hasMore: boolean; source: "saved" | "MFDS" };
type SearchSnapshot = { category: DrugSearchCategory; query: string; result: DrugSearchResult; page: number };
type State<T> = [T, Dispatch<SetStateAction<T>>];

const OrderProductDraft = createContext<{
  product: State<DrugProduct | null>;
  search: State<SearchSnapshot | null>;
} | null>(null);

export function OrderProductDraftProvider({ children }: { children: ReactNode }) {
  const product = useState<DrugProduct | null>(null);
  const search = useState<SearchSnapshot | null>(null);
  return <OrderProductDraft.Provider value={{ product, search }}>{children}</OrderProductDraft.Provider>;
}

function useDraft() {
  const draft = useContext(OrderProductDraft);
  if (!draft) throw new Error("OrderProductDraftProvider is required.");
  return draft;
}

export function useOrderProductDraft() {
  return useDraft().product;
}

export function useDrugSearchDraft() {
  return useDraft().search;
}
