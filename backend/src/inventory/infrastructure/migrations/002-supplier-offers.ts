import type { Migration } from "../../../database/migrate";

export const inventoryMigration: Migration = {
  id: "002-supplier-offers",
  sql: `
    CREATE TABLE supplier_offers (
      id text PRIMARY KEY,
      product_id bigint NOT NULL REFERENCES products(id),
      supplier_id bigint NOT NULL REFERENCES suppliers(id),
      stock integer NOT NULL CHECK (stock >= 0),
      updated_at text NOT NULL,
      UNIQUE (product_id, supplier_id)
    );

    DO $$
    BEGIN
      IF to_regclass(format('%I.inventory', current_schema())) IS NOT NULL THEN
        LOCK TABLE inventory IN ACCESS EXCLUSIVE MODE;
        INSERT INTO products (name, specification)
          SELECT DISTINCT name, specification FROM inventory;
        INSERT INTO suppliers (name)
          SELECT DISTINCT supplier FROM inventory;
        INSERT INTO supplier_offers (id, product_id, supplier_id, stock, updated_at)
          SELECT i.id, p.id, s.id, i.stock, i."updatedAt"
          FROM inventory i
          JOIN products p ON (p.name, p.specification) = (i.name, i.specification)
          JOIN suppliers s ON s.name = i.supplier;
        ALTER TABLE inventory RENAME TO inventory_legacy;
      ELSE
        INSERT INTO products (name, specification) VALUES
          ('데모 케어정', '100정 / 병 · 가상 품목'),
          ('데모 밸런스캡슐', '30캡슐 / 상자 · 가상 품목'),
          ('데모 클린밴드', '20매 / 상자 · 가상 품목');
        INSERT INTO suppliers (name) VALUES ('온유메디컬'), ('새봄팜');
        INSERT INTO supplier_offers (id, product_id, supplier_id, stock, updated_at)
          SELECT demo.id, p.id, s.id, demo.stock,
                 to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          FROM (VALUES ('item-001', '데모 케어정', '온유메디컬', 2),
                       ('item-002', '데모 밸런스캡슐', '새봄팜', 18),
                       ('item-003', '데모 클린밴드', '온유메디컬', 24))
               AS demo(id, product, supplier, stock)
          JOIN products p ON p.name = demo.product
          JOIN suppliers s ON s.name = demo.supplier;
      END IF;
    END $$;

    CREATE TABLE IF NOT EXISTS inventory_changes (
      id text PRIMARY KEY, "itemId" text NOT NULL,
      "beforeStock" integer NOT NULL, "afterStock" integer NOT NULL,
      reason text NOT NULL, at text NOT NULL
    );
    ALTER TABLE inventory_changes DROP CONSTRAINT IF EXISTS "inventory_changes_itemId_fkey";
    ALTER TABLE inventory_changes ADD CONSTRAINT inventory_changes_offer_fkey
      FOREIGN KEY ("itemId") REFERENCES supplier_offers(id);
  `,
};
