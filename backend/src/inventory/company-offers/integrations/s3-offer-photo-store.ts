import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable, Logger, ServiceUnavailableException, type OnModuleDestroy } from "@nestjs/common";

@Injectable()
export class S3OfferPhotoStore implements OnModuleDestroy {
  private readonly logger = new Logger(S3OfferPhotoStore.name);
  private readonly bucket = process.env.OFFER_PHOTO_S3_BUCKET?.trim();
  private readonly region = process.env.OFFER_PHOTO_S3_REGION?.trim() || process.env.AWS_REGION?.trim();
  private readonly client = this.bucket && this.region ? new S3Client({ region: this.region, maxAttempts: 2 }) : undefined;

  private connection() {
    if (!this.bucket || !this.client) {
      throw new ServiceUnavailableException("판매 품목 사진을 저장할 AWS S3 설정이 필요합니다.");
    }
    return { bucket: this.bucket, client: this.client };
  }

  key(version: string) {
    return `offer-photos/${version}`;
  }

  async put(key: string, contentType: string, bytes: Buffer): Promise<void> {
    const { bucket, client } = this.connection();
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: key, ContentType: contentType, Body: bytes, ServerSideEncryption: "AES256",
    }), { abortSignal: AbortSignal.timeout(6000) }).catch((error: unknown) => {
      this.logger.error("판매 품목 사진 S3 업로드 실패", error instanceof Error ? error.name : undefined);
      throw new ServiceUnavailableException("사진을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    });
  }

  async get(key: string): Promise<Buffer> {
    const { bucket, client } = this.connection();
    try {
      const photo = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }),
        { abortSignal: AbortSignal.timeout(6000) });
      if (!photo.Body) throw new Error("Empty S3 object");
      return Buffer.from(await photo.Body.transformToByteArray());
    } catch (error) {
      this.logger.error("판매 품목 사진 S3 조회 실패", error instanceof Error ? error.name : undefined);
      throw new ServiceUnavailableException("판매 품목 사진을 불러오지 못했습니다.");
    }
  }

  async remove(key: string): Promise<void> {
    const { bucket, client } = this.connection();
    try {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(6000) });
    } catch (error) {
      this.logger.warn(`이전 판매 품목 사진 정리 실패 (${key})`);
    }
  }

  onModuleDestroy() {
    this.client?.destroy();
  }
}
