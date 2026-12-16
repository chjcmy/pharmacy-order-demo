import "reflect-metadata";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { BusinessRegistrationOcr } from "../dist/src/members/pharmacy-signup/integrations/business-registration-ocr.js";

const fixture = new URL("./fixtures/business-registration-ocr-sample.pdf", import.meta.url);

test("가입용 OCR이 PDF에서 등록번호, 대표자 이름, 개업일을 정확히 읽는다", async () => {
  const service = new BusinessRegistrationOcr();
  assert.deepEqual(await service.read(await readFile(fixture)), {
    registrationNumber: "0000000000",
    representativeName: "홍길동",
    openingDate: "2025-03-17",
  });
});
