import type { AdminOverviewService } from "../../application/admin-overview.service";

export type AdminOverviewResponseDto = Awaited<ReturnType<AdminOverviewService["overview"]>>;
