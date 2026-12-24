package io.onyu.backend;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
class ApiErrorHandler {
    @ExceptionHandler(ApiError.class)
    ResponseEntity<Map<String, Object>> handle(ApiError error) {
        return ResponseEntity.status(error.status).body(error.body);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, Object>> invalidJson() {
        return handle(ApiError.badRequest("요청 내용을 확인해 주세요."));
    }
}
