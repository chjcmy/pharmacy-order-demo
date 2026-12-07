import assert from "node:assert/strict";
import test from "node:test";
import { createPharmacyOrderStore } from "../stores/pharmacy-order-store";
import type { DrugProduct, Inventory } from "../types/api";

const offer: Inventory = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "검증용 품목",
  specification: "1상자",
  supplier: "검증용 공급처",
  stock: 5,
  unitPriceKrw: 5_000,
  updatedAt: "2026-12-02T00:00:00.000Z",
};

const product: DrugProduct = {
  itemCode: "202600001",
  itemName: offer.name,
  companyName: offer.supplier,
  drugCategory: null,
  mainIngredient: null,
  storageMethod: null,
  packageUnit: offer.specification,
  appearance: null,
  permitDate: null,
  offerIds: [offer.id],
};

test("keeps a search and draft during navigation, and resets them independently per store", () => {
  const first = createPharmacyOrderStore();
  const second = createPharmacyOrderStore();

  first.getState().setInventory([offer]);
  first.getState().setSearch({
    category: "productName",
    query: product.itemName,
    result: { source: "saved", hasMore: false, items: [product] },
    page: 1,
  });
  first.getState().setSearchPage(2);
  first.getState().setDraftProduct(product);

  assert.equal(first.getState().draftProduct, product);
  assert.equal(first.getState().search?.page, 2);
  assert.equal(second.getState().search, null);
  assert.equal(second.getState().draftProduct, null);
  assert.deepEqual(second.getState().inventory, []);

  second.getState().setInventory([{ ...offer, unitPriceKrw: 4_500 }]);
  first.getState().reset();
  assert.equal(first.getState().search, null);
  assert.equal(first.getState().draftProduct, null);
  assert.deepEqual(first.getState().inventory, []);
  assert.equal(first.getState().updateOfferPrice(offer.id, 9_000), false);
  assert.equal(second.getState().inventory[0].unitPriceKrw, 4_500);
});

test("applies changed prices immutably and skips unchanged or unknown offers", () => {
  const store = createPharmacyOrderStore();
  const another = { ...offer, id: "22222222-2222-4222-8222-222222222222", unitPriceKrw: 6_000 };
  store.getState().setInventory([offer, another]);

  let updates = 0;
  const unsubscribe = store.subscribe(() => updates++);
  assert.equal(store.getState().updateOfferPrice(offer.id, 5_000), false);
  assert.equal(store.getState().updateOfferPrice("missing-offer", 6_000), false);
  assert.equal(updates, 0);

  assert.equal(store.getState().updateOfferPrice(offer.id, 5_500), true);
  assert.equal(store.getState().inventory[0].unitPriceKrw, 5_500);
  assert.equal(store.getState().inventory[1], another);
  assert.equal(offer.unitPriceKrw, 5_000);

  assert.equal(store.getState().updateOfferPrice(offer.id, null), true);
  assert.equal(store.getState().inventory[0].unitPriceKrw, null);
  assert.equal(updates, 2);
  unsubscribe();
});

test("merges new stock without rolling back a price event received during refresh", () => {
  const store = createPharmacyOrderStore();
  store.getState().setInventory([offer]);

  const applyInventory = store.getState().beginInventoryRefresh();
  assert.equal(store.getState().updateOfferPrice(offer.id, 6_000), true);
  applyInventory([{ ...offer, stock: 4 }]);

  assert.equal(store.getState().inventory[0].unitPriceKrw, 6_000);
  assert.equal(store.getState().inventory[0].stock, 4);
});

test("ignores responses from superseded refreshes and before a store reset", () => {
  const store = createPharmacyOrderStore();
  store.getState().setInventory([offer]);

  const applyOlder = store.getState().beginInventoryRefresh();
  const applyLatest = store.getState().beginInventoryRefresh();
  applyLatest([{ ...offer, stock: 4 }]);
  applyOlder([{ ...offer, stock: 8 }]);
  assert.equal(store.getState().inventory[0].stock, 4);

  const applyBeforeReset = store.getState().beginInventoryRefresh();
  store.getState().reset();
  applyBeforeReset([offer]);
  assert.deepEqual(store.getState().inventory, []);
});

test("keeps distinct supplier offers and replaces the quantity for the same offer", () => {
  const store = createPharmacyOrderStore();
  const { setCartLine, removeCartLine, reset } = store.getState();
  const first = { offerId: offer.id, name: offer.name, specification: offer.specification,
    supplier: offer.supplier, quantity: 1, unitPriceKrw: 5_000 };
  const second = { ...first, offerId: "another-offer", supplier: "다른 공급처" };
  setCartLine(first);
  setCartLine(second);
  setCartLine({ ...first, quantity: 3 });
  assert.deepEqual(store.getState().cart, [{ ...first, quantity: 3 }, second]);
  removeCartLine(first.offerId);
  assert.deepEqual(store.getState().cart, [second]);
  reset();
  assert.deepEqual(store.getState().cart, []);
});
