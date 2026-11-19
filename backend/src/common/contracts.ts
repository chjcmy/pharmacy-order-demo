export type Inventory = {
  id: string;
  name: string;
  specification: string;
  supplier: string;
  stock: number;
  updatedAt: string;
  drugProduct?: {
    itemCode: string;
    companyName: string | null;
    mainIngredient: string | null;
  } | null;
};
export type SupplierOfferComparison = Inventory & {
  isOriginalOffer: boolean;
  canFulfill: boolean;
};
export type Order = {
  id: string;
  itemId: string;
  itemName: string;
  supplier: string;
  quantity: number;
  stockAtDecision: number;
  status: "FAILED" | "ACCEPTED";
  reasonCode: "INSUFFICIENT_STOCK" | null;
  reason: string;
  processedAt: string;
  parentOrderId: string | null;
  shippedAt?: string;
  receivedAt?: string;
};
export type OrderEvent = {
  type: "REQUESTED" | "FAILED" | "ACCEPTED";
  at: string;
  message: string;
};
export type OrderDetail = Order & { events: OrderEvent[] };
export type Evidence = {
  order: OrderDetail;
  inventory: Inventory;
  inventoryReadAt: string;
};
export type Analysis = {
  mode: "demo" | "ai";
  summary: string;
  nextAction: string;
  evidence: Evidence;
  toolTrace: { name: string; at: string }[];
  analyzedAt: string;
};

export type PharmacyStock = {
  productId: string;
  name: string;
  specification: string;
  stock: number;
};

export type PharmacyInventory = { items: PharmacyStock[]; ownsOrder: boolean; orderWithoutOwner: boolean };
