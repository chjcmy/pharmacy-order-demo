import { Controller, Get, Header, Headers, Inject, Param, Post } from "@nestjs/common";
import { parseInput } from "../../../common/parse-input";
import { MembersService } from "../../../members/application/members.service";
import { sessionToken } from "../../../members/member-auth/presentation/session-token";
import { AnalysisService } from "../application/analysis.service";
import { analysisOrderIdInput } from "./dto/analysis-request.dto";
import type { AnalysisResponseDto, HealthResponseDto } from "./dto/analysis-response.dto";

@Controller()
export class AnalysisController {
  constructor(
    @Inject(AnalysisService) private readonly analysis: AnalysisService,
    @Inject(MembersService) private readonly members: MembersService,
  ) {}

  @Get("health")
  health(): HealthResponseDto {
    return { status: "ok", analysisMode: this.analysis.mode };
  }

  @Post("orders/:id/analysis")
  @Header("Cache-Control", "no-store")
  async analyze(@Param("id") id: string, @Headers("authorization") authorization?: string): Promise<AnalysisResponseDto> {
    const memberId = await this.members.pharmacyId(sessionToken(authorization));
    return this.analysis.analyze(parseInput(analysisOrderIdInput, id), memberId);
  }
}
