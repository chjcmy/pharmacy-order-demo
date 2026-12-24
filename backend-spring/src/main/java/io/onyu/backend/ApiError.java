package io.onyu.backend;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;

final class ApiError extends RuntimeException {
    final HttpStatus status;
    final Map<String, Object> body = new LinkedHashMap<>();

    ApiError(HttpStatus status, String message) {
        super(message);
        this.status = status;
        body.put("statusCode", status.value());
        body.put("message", message);
    }

    static ApiError badRequest(String message) {
        return new ApiError(HttpStatus.BAD_REQUEST, message);
    }

    static ApiError conflict(String message) {
        return new ApiError(HttpStatus.CONFLICT, message);
    }

    static ApiError priceChanged(Integer price) {
        var error = conflict("현재 판매 단가를 다시 확인해 주세요.");
        error.body.put("code", "OFFER_PRICE_CHANGED");
        error.body.put("unitPriceKrw", price);
        return error;
    }
}
