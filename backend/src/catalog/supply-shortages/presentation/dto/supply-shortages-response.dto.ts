import type { MfdsShortageClient } from "../../integrations/mfds-shortage.client";

export type MfdsShortagesResponseDto = Awaited<ReturnType<MfdsShortageClient["search"]>>;
