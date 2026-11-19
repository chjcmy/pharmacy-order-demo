# PDF 텍스트 추출과 OCR

## 배경

사업자등록증명에서 사업자등록번호·개업일·대표자명을 읽어 가입 화면에 미리 채우면 가입자가 다시 타이핑할 일이 줄어듭니다.

## 현재 상태

회원가입에서 **사업자등록증 PDF**를 올리면 백엔드의 `scribe.js-ocr`가 첫 페이지를 읽고, 등록번호·개업연월일·대표자 성명을 채웁니다. 5MB 이하 PDF를 선택하거나 세 항목을 직접 입력할 수 있습니다. OCR은 백엔드의 별도 Node.js 프로세스에서 실행되며, 임시 파일은 처리 후 제거합니다. 첨부한 원본은 [가입을 완료할 때 NAS에 저장](signup.md#가입-서류-저장)합니다.

## OCR 테스트 실행

백엔드 폴더에서 `npm ci`를 실행하면 Scribe.js와 한글·영문 OCR 모델이 설치됩니다. 실행 시에는 설치된 모델 파일을 사용하므로 네트워크 연결 없이 PDF를 처리할 수 있습니다. Scribe.js의 라이선스는 AGPL-3.0입니다. [Scribe.js 소스와 라이선스](https://github.com/scribeocr/scribe.js)

백엔드 폴더에서 `npm run test:ocr`을 실행합니다. 가입에 사용하는 OCR 서비스로 [가상 사업자등록증 PDF](../../backend/test/fixtures/business-registration-ocr-sample.pdf)를 읽어 등록번호, 대표자 성명, 개업일을 검증합니다. 이 PDF에는 개업일과 발급일이 서로 다르게 들어 있습니다.

## 추출 및 확인 흐름

```mermaid
flowchart TD
    A["사업자등록증 PDF 선택"] --> D["첫 페이지를 이미지로 바꿔 한국어 OCR"]
    D --> E["사업자등록번호·개업일·대표자명 추출"]
    E --> F["가입 화면에 채우기"]
    F --> G["가입자가 확인하고 수정한 뒤 제출"]
```

가입자가 확인한 값은 제출 시 [국세청 API](nts-business-registration.md)로 대조합니다. [개설자 심사](../pharmacy-registration-law.md)는 별도 설계입니다.

## 다음 확인

가상 샘플 외의 서식과 촬영 상태에서도 등록번호, 날짜, 이름이 추출되는지 확인합니다.
