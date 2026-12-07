import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";
import type { BusinessRegistration } from "../domain/business-registration";

const result = z.object({
  status_code: z.literal("OK"),
  data: z.tuple([z.object({ b_no: z.string(), valid: z.enum(["01", "02"]) })]),
});

@Injectable()
export class NtsBusinessRegistration {
  async verify(registration: BusinessRegistration) {
    const unavailable = "국세청 사업자 정보를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.";
    const key = process.env.NTS_BUSINESS_API_KEY?.trim();
    if (!key) throw new ServiceUnavailableException(unavailable);
    const url = new URL("https://api.odcloud.kr/api/nts-businessman/v1/validate");
    let valid: "01" | "02";
    try {
      url.searchParams.set("serviceKey", decodeURIComponent(key));
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ businesses: [{
          b_no: registration.registrationNumber,
          start_dt: registration.openingDate.replaceAll("-", ""),
          p_nm: registration.representativeName,
        }] }),
      });
      if (!response.ok) throw new Error("NTS request failed");
      const [record] = result.parse(await response.json()).data;
      if (record.b_no !== registration.registrationNumber) throw new Error("Unexpected registration number");
      valid = record.valid;
    } catch {
      throw new ServiceUnavailableException(unavailable);
    }
    if (valid !== "01") {
      throw new BadRequestException("사업자 정보가 국세청 기록과 일치하지 않아요. 등록번호, 개업일, 대표자 성명을 확인해 주세요.");
    }
  }
}
