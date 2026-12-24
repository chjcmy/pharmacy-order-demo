package io.onyu.backend;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
class PharmacySessions {
    private static final Pattern BEARER = Pattern.compile("Bearer ([A-Za-z0-9_-]{43})", Pattern.CASE_INSENSITIVE);

    private final JdbcClient jdbc;

    PharmacySessions(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    UUID pharmacyId(String authorization) {
        var match = BEARER.matcher(authorization == null ? "" : authorization);
        if (!match.matches()) {
            throw loginRequired();
        }
        var member = jdbc.sql("""
                SELECT m.id, m.pharmacy_name IS NOT NULL AND NOT m.is_admin AS pharmacy
                FROM member_sessions s JOIN members m ON m.id = s.member_id
                WHERE s.token_hash = :hash AND s.expires_at > now()
                """)
                .param("hash", tokenHash(match.group(1)))
                .query((rs, row) -> new SessionMember(rs.getObject("id", UUID.class), rs.getBoolean("pharmacy")))
                .optional().orElseThrow(PharmacySessions::loginRequired);
        if (!member.pharmacy()) {
            throw new ApiError(HttpStatus.FORBIDDEN, "약국 계정으로 로그인해 주세요.");
        }
        return member.id();
    }

    private static ApiError loginRequired() {
        return new ApiError(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다.");
    }

    private static String tokenHash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 provider is unavailable", error);
        }
    }

    private record SessionMember(UUID id, boolean pharmacy) {}
}
