import type { MigrationInterface, QueryRunner } from "typeorm";

export class BackfillSupplierOfferStockUnits1796688000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Finish active stock writes before comparing the two representations.
    await runner.query("LOCK TABLE supplier_offers IN EXCLUSIVE MODE");
    await runner.query("LOCK TABLE supplier_offer_stock_units IN SHARE ROW EXCLUSIVE MODE");

    const [excess] = await runner.query(`
      SELECT offer.id AS offer_id
      FROM supplier_offers AS offer
      JOIN supplier_offer_stock_units AS unit ON unit.offer_id = offer.id
      GROUP BY offer.id, offer.stock
      HAVING count(*) > offer.stock
      ORDER BY offer.id
      LIMIT 1
    `);
    if (excess) {
      throw new Error(`포장 단위 행이 기존 재고보다 많습니다. 판매 품목을 확인해 주세요. offerId=${excess.offer_id}`);
    }

    await runner.query(`
      WITH missing_units AS (
        SELECT offer.id AS offer_id, offer.stock - count(unit.unit_id) AS quantity
        FROM supplier_offers AS offer
        LEFT JOIN supplier_offer_stock_units AS unit ON unit.offer_id = offer.id
        GROUP BY offer.id, offer.stock
        HAVING count(unit.unit_id) < offer.stock
      )
      INSERT INTO supplier_offer_stock_units (offer_id)
      SELECT missing.offer_id
      FROM missing_units AS missing
      CROSS JOIN LATERAL generate_series(1::bigint, missing.quantity)
    `);
  }

  async down(_runner: QueryRunner): Promise<void> {
    // Keep stock units because the application may have since reserved or added them.
  }
}
