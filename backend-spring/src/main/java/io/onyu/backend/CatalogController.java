package io.onyu.backend;

import java.sql.Array;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class CatalogController {
    private final JdbcClient jdbc;

    CatalogController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/catalog/drug-products")
    SearchResult search(@RequestParam MultiValueMap<String, String> params) {
        String category = "productName";
        String query = "";
        if (!params.isEmpty()) {
            category = params.getFirst("category");
            if (!"productName".equals(category) && !"mainIngredient".equals(category)) {
                throw ApiError.badRequest("제품명 또는 주성분을 선택해 주세요.");
            }
            String value = params.getFirst("q");
            if (value == null || params.get("q").size() != 1 || value.strip().isEmpty()) {
                throw ApiError.badRequest("검색어를 입력해 주세요.");
            }
            query = value.strip();
            if (query.length() > 100) {
                throw ApiError.badRequest("검색어를 100자 이내로 입력해 주세요.");
            }
            if (params.size() != 2 || params.get("category").size() != 1) {
                throw ApiError.badRequest("검색 조건을 확인해 주세요.");
            }
        }

        var rows = jdbc.sql("""
                SELECT d.item_code, d.item_name, d.company_name, d.drug_category,
                       d.package_unit, d.main_ingredient, d.storage_method, d.appearance,
                       to_char(d.permit_date, 'YYYY-MM-DD') AS permit_date,
                       ARRAY(
                           SELECT o.id FROM products p JOIN supplier_offers o ON o.product_id = p.id
                           WHERE p.drug_item_code = d.item_code ORDER BY o.id
                       ) AS offer_ids
                FROM drug_products d
                WHERE CASE
                    WHEN :q = '' THEN TRUE
                    WHEN :category = 'mainIngredient' THEN strpos(lower(d.main_ingredient), lower(:q)) > 0
                    WHEN :q ~ '^[0-9]{9}$' THEN d.item_code = :q
                    ELSE strpos(lower(d.item_name), lower(:q)) > 0
                END
                ORDER BY d.item_name, d.item_code
                LIMIT 51
                """)
                .params(Map.of("category", category, "q", query))
                .query((rs, row) -> new DrugProduct(
                        rs.getString("item_code"), rs.getString("item_name"), rs.getString("company_name"),
                        rs.getString("drug_category"), rs.getString("package_unit"), rs.getString("main_ingredient"),
                        rs.getString("storage_method"), rs.getString("appearance"), rs.getString("permit_date"),
                        offerIds(rs.getArray("offer_ids"))))
                .list();
        return new SearchResult(rows.subList(0, Math.min(rows.size(), 50)), rows.size() > 50, "saved");
    }

    private List<String> offerIds(Array array) throws SQLException {
        try {
            return List.of((String[]) array.getArray());
        } finally {
            array.free();
        }
    }

    record SearchResult(List<DrugProduct> items, boolean hasMore, String source) {}
    record DrugProduct(String itemCode, String itemName, String companyName, String drugCategory,
                       String packageUnit, String mainIngredient, String storageMethod, String appearance,
                       String permitDate, List<String> offerIds) {}
}
