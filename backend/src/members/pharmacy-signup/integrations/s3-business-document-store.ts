import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable, OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import type { BusinessDocumentStore } from "../application/business-document-store";

@Injectable()
export class S3BusinessDocumentStore implements BusinessDocumentStore, OnModuleDestroy {
  private readonly bucket = process.env.MEMBER_DOCUMENT_S3_BUCKET?.trim();
  private readonly client = this.makeClient();

  private makeClient() {
    const endpoint = process.env.MEMBER_DOCUMENT_S3_ENDPOINT?.trim();
    const region = process.env.MEMBER_DOCUMENT_S3_REGION?.trim();
    const accessKeyId = process.env.MEMBER_DOCUMENT_S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.MEMBER_DOCUMENT_S3_SECRET_ACCESS_KEY?.trim();
    if (!region || !this.bucket) return undefined;

    if (endpoint) {
      if (!accessKeyId || !secretAccessKey) return undefined;
      return new S3Client({
        endpoint,
        region,
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: true,
        maxAttempts: 2,
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      });
    }

    if (accessKeyId || secretAccessKey) return undefined;
    return new S3Client({ region, maxAttempts: 2 });
  }

  async save(key: string, document: Buffer) {
    if (!this.client || !this.bucket) {
      throw new ServiceUnavailableException("가입 서류 저장소를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    }
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: document,
      ContentType: "application/pdf",
    }), { abortSignal: AbortSignal.timeout(5000) });
  }

  async remove(key: string) {
    if (!this.client || !this.bucket) return;
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(5000),
    });
  }

  onModuleDestroy() {
    this.client?.destroy();
  }
}
