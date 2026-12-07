import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Post, Query } from "@nestjs/common";
import type { ZodType } from "zod";
import { MembersService } from "../../application/members.service";
import type { MemberResponseDto } from "../../shared/presentation/dto/member-response.dto";
import { demoLoginAccountType, memberLoginInput } from "./dto/member-auth-request.dto";
import type { MemberSessionResponseDto } from "./dto/member-session-response.dto";
import { sessionToken } from "./session-token";

function parseMemberInput<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException("이메일과 8~128자 비밀번호를 확인하세요. 가입 시 약국명과 주소가 필요합니다.");
  }
  return result.data;
}

@Controller("members")
export class MemberAuthController {
  constructor(@Inject(MembersService) private readonly members: MembersService) {}

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  login(@Body() body: unknown): Promise<MemberSessionResponseDto> {
    const { email, password, accountType } = parseMemberInput(memberLoginInput, body);
    return this.members.login(email, password, accountType);
  }

  @Post("demo-login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  demoLogin(@Query("accountType") accountType: unknown): Promise<MemberSessionResponseDto> {
    const parsed = demoLoginAccountType.safeParse(accountType);
    if (!parsed.success) throw new BadRequestException("계정 유형을 확인해 주세요.");
    return this.members.loginDemo(parsed.data);
  }

  @Get("me")
  @Header("Cache-Control", "no-store")
  me(@Headers("authorization") authorization?: string): Promise<MemberResponseDto> {
    return this.members.me(sessionToken(authorization));
  }

  @Post("logout")
  @HttpCode(204)
  logout(@Headers("authorization") authorization?: string) {
    return this.members.logout(sessionToken(authorization));
  }
}
