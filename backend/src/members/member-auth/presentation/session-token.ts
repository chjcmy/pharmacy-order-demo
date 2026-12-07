import { UnauthorizedException } from "@nestjs/common";

export function sessionToken(authorization?: string) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? "")?.[1];
  if (!token) throw new UnauthorizedException("로그인이 필요합니다.");
  return token;
}
