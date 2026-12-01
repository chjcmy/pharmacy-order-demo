import type { OrderDetail } from "../../../common/contracts";
import type { MembersRepository } from "../../infrastructure/members.repository";

export type AdminOverviewResponseDto = Awaited<ReturnType<MembersRepository["accountCounts"]>> & {
  orders: OrderDetail[];
};
