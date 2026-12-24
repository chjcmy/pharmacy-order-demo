package io.onyu.backend;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PaymentPreparationController {
    private static final Set<String> ORDER_FIELDS =
            Set.of("itemId", "quantity", "parentOrderId", "expectedUnitPriceKrw");
    private static final Pattern UUID_FORMAT = Pattern.compile(
            "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
            Pattern.CASE_INSENSITIVE);

    private final PharmacySessions sessions;
    private final PaymentPreparation service;

    PaymentPreparationController(PharmacySessions sessions, PaymentPreparation service) {
        this.sessions = sessions;
        this.service = service;
    }

    @PostMapping("/members/payment-prepare")
    @ResponseStatus(HttpStatus.CREATED)
    PaymentPreparation.PreparedPayment prepare(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestBody JsonNode input) {
        UUID member = sessions.pharmacyId(authorization);
        if (key == null || !UUID_FORMAT.matcher(key).matches()) {
            throw ApiError.badRequest("결제 요청 번호를 확인해 주세요.");
        }
        if (!input.isObject()) {
            throw ApiError.badRequest("발주 정보를 확인해 주세요.");
        }
        input.fieldNames().forEachRemaining(field -> {
            if (!ORDER_FIELDS.contains(field)) {
                throw ApiError.badRequest("발주 정보를 확인해 주세요.");
            }
        });
        var itemId = input.path("itemId");
        var quantity = input.path("quantity");
        var parent = input.path("parentOrderId");
        var price = input.path("expectedUnitPriceKrw");
        if (!itemId.isTextual() || itemId.textValue().isEmpty() || itemId.textValue().length() > 100
                || !validInteger(quantity, 10_000)
                || (!parent.isMissingNode() && (!parent.isTextual() || !UUID_FORMAT.matcher(parent.textValue()).matches()))
                || (!price.isMissingNode() && !validInteger(price, Integer.MAX_VALUE))) {
            throw ApiError.badRequest("발주 정보를 확인해 주세요.");
        }
        return service.prepare(member, UUID.fromString(key), itemId.textValue(), quantity.intValue(),
                price.isMissingNode() ? null : price.intValue(), input.toString());
    }

    private boolean validInteger(JsonNode value, int max) {
        return value.isNumber() && value.canConvertToExactIntegral() && value.canConvertToInt()
                && value.intValue() >= 1 && value.intValue() <= max;
    }
}
