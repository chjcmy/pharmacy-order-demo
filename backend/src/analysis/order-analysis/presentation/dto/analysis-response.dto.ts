import type { Analysis } from "../../../../common/contracts";

export type { Analysis as AnalysisResponseDto } from "../../../../common/contracts";

export type HealthResponseDto = { status: "ok"; analysisMode: Analysis["mode"] };
