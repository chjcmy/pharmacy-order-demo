import { ServiceUnavailableException } from "@nestjs/common";

type MfdsKeyName = "MFDS_SHORTAGE_SERVICE_KEY" | "MFDS_PRODUCT_SERVICE_KEY";

export function mfdsServiceKey(name: MfdsKeyName): string {
  const configured = process.env[name]?.trim();
  if (!configured) {
    throw new ServiceUnavailableException(`식약처 API 인증키(${name})가 설정되지 않았습니다.`);
  }

  // The portal provides both decoded and percent-encoded keys.
  try {
    return decodeURIComponent(configured);
  } catch {
    throw new ServiceUnavailableException(`식약처 API 인증키(${name})의 형식을 확인해 주세요.`);
  }
}
