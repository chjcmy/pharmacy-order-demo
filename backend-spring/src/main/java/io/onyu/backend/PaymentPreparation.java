package io.onyu.backend;

import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class PaymentPreparation {
    private final JdbcClient jdbc;

    PaymentPreparation(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    public PreparedPayment prepare(UUID member, UUID id, String itemId, int quantity,
                                   Integer expectedPrice, String input) {
        var offer = jdbc.sql("""
                SELECT p.name, o.unit_price_krw, o.sales_paused, o.stock
                FROM supplier_offers o JOIN products p ON p.id = o.product_id
                WHERE o.id = :itemId
                """)
                .param("itemId", itemId)
                .query((rs, row) -> new Offer(rs.getString("name"), rs.getObject("unit_price_krw", Integer.class),
                        rs.getBoolean("sales_paused"), rs.getInt("stock")))
                .optional().orElseThrow(() -> new ApiError(HttpStatus.NOT_FOUND, "품목을 찾을 수 없습니다."));
        if (offer.price() == null || offer.price() <= 0 || !Objects.equals(offer.price(), expectedPrice)) {
            throw ApiError.priceChanged(offer.price());
        }
        if (offer.paused() || offer.stock() < quantity) {
            throw ApiError.conflict("현재 수량으로 발주할 수 없습니다.");
        }

        var payment = jdbc.sql("""
                INSERT INTO order_payments (id, member_id, input, amount, order_name)
                VALUES (:id, :member, CAST(:input AS jsonb), :amount, :name)
                ON CONFLICT (id) DO UPDATE SET id = excluded.id
                WHERE order_payments.member_id = excluded.member_id
                  AND order_payments.input = excluded.input AND order_payments.status = 'PENDING'
                RETURNING order_name, amount
                """)
                .param("id", id).param("member", member).param("input", input)
                .param("amount", (long) offer.price() * quantity).param("name", offer.name())
                .query((rs, row) -> new PreparedPayment(id, rs.getString("order_name"), rs.getLong("amount")))
                .optional().orElseThrow(() -> ApiError.conflict("새 결제 요청으로 다시 시도해 주세요."));

        long reserved = jdbc.sql("""
                SELECT count(*) FROM supplier_offer_stock_units
                WHERE offer_id = :itemId AND reserved_by_payment_id = :id
                """).param("itemId", itemId).param("id", id).query(Long.class).single();
        if (reserved == quantity) {
            return payment;
        }
        if (reserved > 0) {
            throw ApiError.conflict("이미 발주 중인 품목이 있습니다. 잠시 후 다시 시도해 주세요.");
        }

        var units = jdbc.sql("""
                SELECT unit_id FROM supplier_offer_stock_units
                WHERE offer_id = :itemId AND reserved_by_payment_id IS NULL
                ORDER BY unit_id LIMIT :quantity FOR UPDATE SKIP LOCKED
                """).param("itemId", itemId).param("quantity", quantity).query(Long.class).list();
        if (units.size() != quantity) {
            throw ApiError.conflict("현재 수량으로 발주할 수 없습니다.");
        }
        int updated = jdbc.sql("""
                UPDATE supplier_offer_stock_units SET reserved_by_payment_id = :id
                WHERE offer_id = :itemId AND unit_id IN (:units) AND reserved_by_payment_id IS NULL
                """).param("id", id).param("itemId", itemId).param("units", units).update();
        if (updated != units.size()) {
            throw ApiError.conflict("예약 수량이 일치하지 않습니다.");
        }
        return payment;
    }

    record PreparedPayment(UUID orderId, String orderName, long amount) {}
    private record Offer(String name, Integer price, boolean paused, int stock) {}
}
