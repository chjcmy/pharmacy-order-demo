import { BadGatewayException, Injectable } from "@nestjs/common";
import { z } from "zod";
import { mfdsServiceKey } from "../../shared/integrations/mfds-service-key";

const endpoint =
  "https://apis.data.go.kr/1471000/MdcinSuplyLackService03/getMdcinSuplyLackList01";

const record = z.object({
  ITEM_NAME: z.string().min(1),
  ENTP_NAME: z.string().nullish(),
  ITEM_SEQ: z.string().nullish(),
  EDI_CODE: z.string().nullish(),
  SHORT_SUPPLY_EXPT_DATE: z.string().nullish(),
  SHORT_SUPPLY_REASON: z.string().nullish(),
  SUPPLY_PLAN_DATE: z.string().nullish(),
  REPORT_DATE: z.string().nullish(),
});

const reports = z.union([z.array(record), record])
  .transform((value) => Array.isArray(value) ? value : [value]);
const wrappedReport = z.object({ item: reports.nullish() }).strict()
  .transform(({ item }) => item ?? []);
const items = z.union([
  reports,
  wrappedReport,
  z.array(wrappedReport).transform((value) => value.flat()),
  z.literal("").transform(() => []),
]).nullish().transform((value) => value ?? []);
const payload = z.object({
  header: z.object({ resultCode: z.union([z.string(), z.number()]) }),
  body: z.object({
    pageNo: z.coerce.number().int().positive(),
    numOfRows: z.coerce.number().int().positive(),
    totalCount: z.coerce.number().int().nonnegative(),
    items,
  }),
});

export type ShortageSearch = {
  itemName: string;
  entpName?: string;
  pageNo: number;
  numOfRows: number;
};

@Injectable()
export class MfdsShortageClient {
  async search(query: ShortageSearch) {
    const url = new URL(endpoint);
    url.searchParams.set("serviceKey", mfdsServiceKey("MFDS_SHORTAGE_SERVICE_KEY"));
    url.searchParams.set("type", "json");
    url.searchParams.set("itemName", query.itemName);
    if (query.entpName) url.searchParams.set("entpName", query.entpName);
    url.searchParams.set("pageNo", String(query.pageNo));
    url.searchParams.set("numOfRows", String(query.numOfRows));

    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      });
      if (!response.ok) throw new Error("MFDS request failed");

      const data = payload.parse(await response.json());
      if (!/^0+$/.test(String(data.header.resultCode))) {
        throw new Error("MFDS returned an error result");
      }

      return {
        source: "MFDS",
        pageNo: data.body.pageNo,
        numOfRows: data.body.numOfRows,
        totalCount: data.body.totalCount,
        items: data.body.items.map((row) => ({
          itemName: row.ITEM_NAME,
          companyName: row.ENTP_NAME ?? null,
          itemCode: row.ITEM_SEQ ?? null,
          standardCode: row.EDI_CODE ?? null,
          expectedShortageDate: row.SHORT_SUPPLY_EXPT_DATE ?? null,
          shortageReason: row.SHORT_SUPPLY_REASON ?? null,
          expectedRecoveryDate: row.SUPPLY_PLAN_DATE ?? null,
          reportDate: row.REPORT_DATE ?? null,
        })),
      };
    } catch {
      // Keep the request URL and authentication key out of errors and logs.
      throw new BadGatewayException("식약처 공급부족 정보를 조회하지 못했습니다. 인증키와 활용 승인 상태를 확인해 주세요.");
    }
  }
}
