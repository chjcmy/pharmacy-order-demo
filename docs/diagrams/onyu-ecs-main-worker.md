# 온유 AWS 시연 배포와 SSE 워커 실험

[공개 시연 사이트](https://onyu-frontend.amplify.app/) · [클라우드 구성도](../aws-architecture.svg)

## 현재 시연 배포

```mermaid
flowchart LR
    browser[약국·공급처 브라우저] -->|HTTPS| amplify[AWS Amplify Hosting · Next.js]
    amplify -->|NestJS API 요청과 SSE 응답 중계| alb[Application Load Balancer]
    subgraph sydney[시드니 리전 ap-southeast-2]
      alb -->|대상 포트 4100| ecs[ECS Fargate · NestJS 메인]
      ecs --> pg[(RDS PostgreSQL)]
      ecs --> redis[(ElastiCache Redis)]
      ecs --> s3[S3 · 서류와 판매 품목 사진]
      ecs --> sqs[SQS FIFO · 재고 작업 큐]
    end
```

2026년 12월 17일 기준 공개 홈과 계정 페이지가 HTTP 200으로 응답했다. 로그인된 약국 화면에서 로수바틴을 검색해 판매처와 단가 조회를 확인했다. Amplify는 공개 URL로 확인했고 앱의 콘솔 리전은 확인되지 않았다.

- ECS 서비스 `onyu-backend`는 Fargate 태스크 `onyu-backend:3`을 1개 실행 중이었다. 기본 배포는 `COMPLETED`, ALB 대상은 `healthy`였고 NestJS 상태 확인은 `{"status":"ok","analysisMode":"demo"}`를 반환했다.
- RDS PostgreSQL `onyu-postgres`와 ElastiCache Redis `onyu-redis`는 모두 `available`이었다. ECS 태스크에 S3 버킷 및 SQS 큐 설정이 주입돼 있으며 SQS FIFO 큐의 존재를 확인했다. 서류 업로드와 큐 소비는 이번 배포 점검 범위 밖이었다.
- 현재 시연 배포의 SSE 연결은 NestJS 메인이 유지한다. ECS 클러스터의 서비스 목록에는 `onyu-backend` 1개가 확인됐다.

## 전용 SSE 워커 분리 실험

별도 로컬 실험에서는 메인이 HTTP 307로 신규 연결을 안내했고 부하 생성기가 SSE 워커에 직접 연결했다. Redis Pub/Sub은 전용 워커에 재고 변경을 전달했다. 8만 연결에서 워커를 켠 뒤 10만 연결에서 기존 8만이 메인에 남고 신규 2만이 워커에 연결됐다. [실험 결과](../benchmarks/sse-scale-out-100k.md)
