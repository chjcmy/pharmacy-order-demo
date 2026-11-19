import type { Migration } from "../../../database/migrate";

export const removeDemoInventoryMigration: Migration = {
  id: "010-remove-demo-inventory",
  sql: `
    CREATE TEMP TABLE demo_offers ON COMMIT DROP AS
    SELECT o.id, p.id AS product_id, s.id AS supplier_id
    FROM supplier_offers o
    JOIN products p ON p.id = o.product_id
    JOIN suppliers s ON s.id = o.supplier_id
    JOIN (VALUES
      ('item-001', '데모 케어정', '100정 / 병 · 가상 품목', '온유메디컬'),
      ('item-002', '데모 밸런스캡슐', '30캡슐 / 상자 · 가상 품목', '새봄팜'),
      ('item-003', '데모 클린밴드', '20매 / 상자 · 가상 품목', '온유메디컬')
    ) AS demo(offer_id, product_name, specification, supplier_name)
      ON (o.id, p.name, p.specification, s.name) =
         (demo.offer_id, demo.product_name, demo.specification, demo.supplier_name)
    WHERE p.drug_item_code IS NULL AND s.pharmaceutical_company_id IS NULL;

    DELETE FROM inventory_changes WHERE "itemId" IN (SELECT id FROM demo_offers);
    DELETE FROM orders WHERE offer_id IN (SELECT id FROM demo_offers);
    DELETE FROM supplier_offers WHERE id IN (SELECT id FROM demo_offers);
    DELETE FROM products p
      WHERE p.id IN (SELECT product_id FROM demo_offers)
        AND NOT EXISTS (SELECT 1 FROM supplier_offers o WHERE o.product_id = p.id);
    DELETE FROM suppliers s
      WHERE s.id IN (SELECT supplier_id FROM demo_offers)
        AND NOT EXISTS (SELECT 1 FROM supplier_offers o WHERE o.supplier_id = s.id);
  `,
};
