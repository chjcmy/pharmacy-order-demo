// HTTP API response types. Keep in sync with the backend API contract.
export type Inventory = {
  id: string;
  name: string;
  specification: string;
  supplier: string;
  stock: number;
  unitPriceKrw?: number | null;
  availableStock?: number | null;
  salesPaused?: boolean;
  photoVersion?: string | null;
  updatedAt: string;
  drugProduct?: Pick<DrugProduct, "itemCode" | "companyName" | "mainIngredient"> | null;
};
export type CompanyOfferPriceResponse = {
  offerId: string;
  newPrice: number;
  changedAt: string | null;
};

export type DrugProduct = {
  itemCode: string;
  itemName: string;
  companyName: string | null;
  drugCategory: string | null;
  packageUnit: string | null;
  mainIngredient: string | null;
  storageMethod: string | null;
  appearance: string | null;
  permitDate: string | null;
  offerIds: string[];
};
export type OrderCancellation = {
  status: "CANCELLED" | "RETURN_REQUESTED" | "RETURNING" | "REFUND_PENDING";
  requestedBy?: "COMPANY";
  reason: string;
  requestedAt: string;
  returningAt?: string;
  updatedAt: string;
};

export type Order = {
  id: string;
  itemId: string;
  itemName: string;
  supplier: string;
  quantity: number;
  unitPriceKrw?: number;
  totalAmountKrw?: number;
  stockAtDecision: number;
  status: "FAILED" | "ACCEPTED";
  reasonCode: "INSUFFICIENT_STOCK" | null;
  reason: string;
  processedAt: string;
  parentOrderId: string | null;
  shippedAt?: string;
  receivedAt?: string;
  cancellation?: OrderCancellation;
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

export type Member = {
  id: string;
  email: string;
  createdAt: string;
} & (
  | { accountType: "pharmacy"; pharmacyName: string; pharmacyAddress: string | null; pharmacyCoordinates: { latitude: number; longitude: number } | null }
  | { accountType: "company"; companyId: string; companyName: string }
  | { accountType: "admin" }
);

export type PharmacyStock = {
  productId: string;
  name: string;
  specification: string;
  stock: number;
};

export type PharmacyInventory = { items: PharmacyStock[]; ownsOrder: boolean; orderWithoutOwner: boolean };

export type OrderReturn = {
  id: string;
  orderId: string;
  quantity: number;
  reason: string;
  requestedAt: string;
  carrier: string | null;
  pickupDate: string | null;
  pickupReference: string | null;
  pickedUpAt: string | null;
};

export type CompanyOrderReturn = OrderReturn & {
  itemName: string;
  specification: string;
  pharmacyName: string;
  pharmacyAddress: string | null;
};
