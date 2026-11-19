import { Controller, Get, Inject, Param, Post } from "@nestjs/common";
import { AnalysisService } from "../application/analysis.service";

@Controller()
export class AnalysisController {
  constructor(@Inject(AnalysisService) private readonly analysis: AnalysisService) {}

  @Get("health")
  health() {
    return { status: "ok", analysisMode: this.analysis.mode };
  }

  @Post("orders/:id/analysis")
  analyze(@Param("id") id: string) {
    return this.analysis.analyze(id);
  }
}
