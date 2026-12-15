import type { PharmacyCoordinates } from "../domain/pharmacy-coordinates";
import { PHARMACY_GEOCODER, type PharmacyGeocoder } from "../pharmacy-search/application/pharmacy-geocoder";
import { ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import { SESSION_DURATION_MS, type AccountType } from "../domain/member";
import { hashPassword, tokenHash, verifyPassword } from "../member-auth/credentials";
import { MEMBER_STORE, type MemberStore } from "./member-store";
import { BUSINESS_DOCUMENT_STORE, type BusinessDocumentStore } from "../pharmacy-signup/application/business-document-store";
@Injectable()
export class MembersService {
  private readonly logger = new Logger(MembersService.name);

  constructor(
    @Inject(MEMBER_STORE) private readonly repository: MemberStore,
    @Inject(BUSINESS_DOCUMENT_STORE) private readonly documents: BusinessDocumentStore,
    @Inject(PHARMACY_GEOCODER) private readonly geocoder: PharmacyGeocoder,
  ) {}

  async signup(email: string, password: string, pharmacyName: string, pharmacyAddress: string, document?: Buffer, coordinates?: PharmacyCoordinates) {
    const location = coordinates ?? await this.geocoder.geocode(pharmacyAddress);
    const passwordHash = await hashPassword(password);
    const memberId = randomUUID();
    const documentKey = document ? `members/${memberId}/business-registration.pdf` : undefined;
    if (document && documentKey) {
      try {
        await this.documents.save(documentKey, document);
      } catch {
        this.logger.warn(`사업자등록증 저장 실패 (${documentKey})`);
        await this.removeUnusedDocument(documentKey);
        throw new ServiceUnavailableException("가입 서류를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    }

    try {
      const member = await this.repository.create(memberId, email, pharmacyName, pharmacyAddress, passwordHash, documentKey, location);
      if (!member) throw new ConflictException("이미 가입된 이메일입니다.");
      return member;
    } catch (error) {
      if (documentKey) {
        const linked = error instanceof ConflictException ? false :
          await this.repository.hasBusinessDocument(documentKey).catch(() => {
            this.logger.warn(`사업자등록증 연결 확인 실패 (${documentKey})`);
            return true;
          });
        if (!linked) await this.removeUnusedDocument(documentKey);
      }
      throw error;
    }
  }

  private async removeUnusedDocument(key: string) {
    await this.documents.remove(key).catch(() => this.logger.warn(`사업자등록증 정리 실패 (${key})`));
  }

  async login(email: string, password: string, accountType: AccountType = "pharmacy") {
    const member = await this.repository.credentials(email, accountType);
    const valid = await verifyPassword(password, member?.passwordHash);
    if (!valid || !member) {
      throw new UnauthorizedException("이메일 또는 비밀번호를 확인하세요.");
    }

    return this.createSession(member.id);
  }

  async loginDemo(accountType: AccountType = "pharmacy") {
    const demoId = (accountType === "company"
      ? process.env.DEMO_LOGIN_COMPANY_MEMBER_ID
      : process.env.DEMO_LOGIN_MEMBER_ID)?.trim();
    if ((process.env.NODE_ENV === "production" && process.env.DEMO_LOGIN_ENABLED !== "true") || !demoId) {
      throw new NotFoundException("테스트 로그인을 사용할 수 없어요.");
    }
    const email = accountType === "company"
      ? process.env.DEMO_LOGIN_COMPANY_EMAIL?.trim() || "company-demo@example.test"
      : process.env.DEMO_LOGIN_PHARMACY_EMAIL?.trim() || "ocr-screen@example.test";
    if (!email.endsWith("@example.test")) {
      throw new NotFoundException("테스트 계정을 찾을 수 없어요.");
    }
    const member = await this.repository.credentials(email, accountType);
    if (member?.id !== demoId) {
      throw new NotFoundException("테스트 계정을 찾을 수 없어요.");
    }
    return this.createSession(member.id);
  }

  private async createSession(memberId: string) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
    await this.repository.createSession(memberId, tokenHash(token), expiresAt);
    return { token, expiresAt };
  }

  async pharmacyId(token: string) {
    const member = await this.me(token);
    if (member.accountType !== "pharmacy") throw new ForbiddenException("약국 계정으로 로그인해 주세요.");
    return member.id;
  }

  async requireAdmin(token: string) {
    const member = await this.me(token);
    if (member.accountType !== "admin") throw new ForbiddenException("관리자 계정으로 로그인해 주세요.");
  }

  async companyId(token: string) {
    const member = await this.me(token);
    if (member.accountType !== "company") throw new ForbiddenException("제약사 계정으로 로그인해 주세요.");
    return member.companyId;
  }

  async me(token: string) {
    const member = await this.repository.findBySession(tokenHash(token));
    if (!member) throw new UnauthorizedException("로그인이 필요합니다.");
    return member;
  }

  async logout(token: string) {
    await this.repository.deleteSession(tokenHash(token));
  }
}
