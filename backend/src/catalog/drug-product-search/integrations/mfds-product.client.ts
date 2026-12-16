import { BadGatewayException, Injectable } from "@nestjs/common";
import { z } from "zod";
import { mfdsServiceKey } from "../../shared/integrations/mfds-service-key";

const endpoint =
  "https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnDtlInq08";

const product = z.object({
  ITEM_NAME: z.string().min(1),
  ITEM_SEQ: z.string().nullish(),
  ENTP_NAME: z.string().nullish(),
  SPCLTY_PBLC: z.string().nullish(),
  ETC_OTC_CODE: z.string().nullish(),
  PACK_UNIT: z.string().nullish(),
  MAIN_ITEM_INGR: z.string().nullish(),
  STORAGE_METHOD: z.string().nullish(),
  CHART: z.string().nullish(),
  ITEM_PERMIT_DATE: z.string().nullish(),
});

function permitDate(value?: string | null): string | null {
  const date = value?.trim().replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  const parsed = z.iso.date().safeParse(date);
  return parsed.success ? parsed.data : null;
}

const productList = z.union([z.array(product), product])
  .transform((value) => Array.isArray(value) ? value : [value]);

const payload = z.object({
  header: z.object({ resultCode: z.union([z.string(), z.number()]) }),
  body: z.object({
    pageNo: z.coerce.number().int().positive(),
    numOfRows: z.coerce.number().int().positive(),
    totalCount: z.coerce.number().int().nonnegative(),
    items: z.union([
      productList,
      z.object({ item: productList.nullish() }).strict().transform(({ item }) => item ?? []),
      z.literal("").transform(() => []),
    ]).nullish().transform((value) => value ?? []),
  }),
});

type ProductSearch = (
  | { itemName: string }
  | { itemCode: string }
  | { mainIngredient: string }
) & {
  entpName?: string;
  pageNo: number;
  numOfRows: number;
};

@Injectable()
export class MfdsProductClient {
  async search(query: ProductSearch) {
    const url = new URL(endpoint);
    url.searchParams.set("serviceKey", mfdsServiceKey("MFDS_PRODUCT_SERVICE_KEY"));
    url.searchParams.set("type", "json");
    if ("itemName" in query) url.searchParams.set("item_name", query.itemName);
    if ("itemCode" in query) url.searchParams.set("item_seq", query.itemCode);
    if ("mainIngredient" in query) url.searchParams.set("main_item_ingr", query.mainIngredient);
    if (query.entpName) url.searchParams.set("entp_name", query.entpName);
    url.searchParams.set("pageNo", String(query.pageNo));
    url.searchParams.set("numOfRows", String(query.numOfRows));

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: "error" });
      if (!response.ok) throw new Error("MFDS request failed");

      const { header, body } = payload.parse(await response.json());
      if (!/^0+$/.test(String(header.resultCode))) {
        throw new Error("MFDS returned an error result");
      }

      return {
        source: "MFDS",
        pageNo: body.pageNo,
        numOfRows: body.numOfRows,
        totalCount: body.totalCount,
        items: body.items.map((row) => ({
          itemCode: row.ITEM_SEQ ?? null,
          itemName: row.ITEM_NAME,
          companyName: row.ENTP_NAME ?? null,
          drugCategory: row.ETC_OTC_CODE?.trim() || row.SPCLTY_PBLC?.trim() || null,
          packageUnit: row.PACK_UNIT ?? null,
          mainIngredient: row.MAIN_ITEM_INGR?.trim() || null,
          storageMethod: row.STORAGE_METHOD?.trim() || null,
          appearance: row.CHART?.trim() || null,
          permitDate: permitDate(row.ITEM_PERMIT_DATE),
        })),
      };
    } catch {
      throw new BadGatewayException(
        "식약처 제품 허가정보를 조회하지 못했습니다. 인증키와 이 API의 활용 승인 상태를 확인해 주세요.",
      );
    }
  }
}
