# 온유 ECS 메인 + 워커 구조도

2026-12-16 실제 구성: 프런트 Next.js는 Amplify Hosting, 백엔드 메인은 ECS Fargate + ALB,
DB는 RDS PostgreSQL, Redis는 ElastiCache. SSE 워커 1개는 목표 구조(아직 미구현)이며
현재 SSE는 메인 프로세스 내 스트림이다. 기존 EC2는 유지 중.

```mermaid
flowchart TD
    user["약국 · 공급처 브라우저"]
    amplify["Amplify Hosting<br/>Next.js"]
    alb["ALB"]

    subgraph ecs["ECS Fargate · ap-southeast-2"]
        main["메인 NestJS x1<br/>주문·결제·재고 예약 트랜잭션"]
        sse1["SSE 워커 x1 (목표)"]
        inv["인벤토리 워커 (목표)<br/>SQS 소비"]
    end

    redis[("ElastiCache Redis<br/>최신 수량 + Pub/Sub 방송")]
    sqs["SQS FIFO<br/>한 번만 처리할 일"]
    pg[("RDS PostgreSQL<br/>db.t4g.micro")]
    s3[("S3 비공개 버킷<br/>가입 서류 · 판매 품목 사진")]

    user --> amplify
    amplify -->|API_ORIGIN| alb --> main
    user -.->|SSE 연결 (목표)| alb -.-> sse1
    main -->|최신 수량 저장 후 PUBLISH (목표)| redis
    redis -.->|SUBSCRIBE| sse1
    main -->|재고 갱신 작업| sqs -.-> inv
    main --> pg
    inv -.-> pg
    main --> s3
```

- 한 번만 처리할 일은 SQS(경쟁 소비), 전부에게 뿌릴 일은 Redis Pub/Sub(방송),
  순서가 중요한 일은 DB 트랜잭션.
- 재연결 복구: Pub/Sub은 재생하지 않으므로 워커가 Redis의 최신 수량을 먼저 보낸다.
- 비밀값은 SSM Parameter Store SecureString으로 ECS 태스크에 주입한다.
