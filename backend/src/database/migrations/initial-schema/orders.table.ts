import type { TableOptions } from "typeorm";

export const ordersTable: TableOptions = {
  name: "orders",
  columns: [
    { name: "id", type: "text", isPrimary: true, primaryKeyConstraintName: "orders_pkey" },
    { name: "requestKey", type: "text" },
    { name: "fingerprint", type: "text" },
    { name: "document", type: "jsonb" },
    { name: "sequence", type: "bigint", isGenerated: true, generationStrategy: "identity", generatedIdentity: "ALWAYS" },
    { name: "offer_id", type: "text" },
    { name: "pharmacy_member_id", type: "uuid", isNullable: true },
    { name: "unit_price_krw", type: "integer", isNullable: true, generatedType: "STORED", asExpression: "((document ->> 'unitPriceKrw'::text))::integer" },
    { name: "total_amount_krw", type: "bigint", isNullable: true, generatedType: "STORED", asExpression: "((document ->> 'totalAmountKrw'::text))::bigint" },
  ],
  uniques: [
    { name: "orders_requestKey_key", columnNames: ["requestKey"] },
  ],
  checks: [
    { name: "orders_price_snapshot", expression: "(((unit_price_krw IS NULL) AND (total_amount_krw IS NULL)) OR ((unit_price_krw IS NOT NULL) AND (total_amount_krw IS NOT NULL) AND (unit_price_krw > 0) AND ((document ->> 'quantity'::text) IS NOT NULL) AND (total_amount_krw = ((unit_price_krw)::bigint * ((document ->> 'quantity'::text))::integer))))" },
  ],
  foreignKeys: [
    { name: "orders_offer_fkey", columnNames: ["offer_id"], referencedTableName: "supplier_offers", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
    { name: "orders_pharmacy_member_id_fkey", columnNames: ["pharmacy_member_id"], referencedTableName: "members", referencedColumnNames: ["id"], onDelete: "NO ACTION", onUpdate: "NO ACTION" },
  ],
};
