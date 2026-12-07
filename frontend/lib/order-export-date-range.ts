import { z } from "zod";

const date = z.iso.date({ error: "날짜를 선택해 주세요." });
const dayMs = 86_400_000;

export const orderExportDateRange = z.object({ from: date, to: date }).refine(
  ({ from, to }) => {
    const days = (Date.parse(to) - Date.parse(from)) / dayMs + 1;
    return days >= 1 && days <= 31;
  },
  { path: ["to"], message: "종료일은 시작일 이후, 최대 31일 범위로 선택해 주세요." },
);

export type OrderExportDateRange = z.infer<typeof orderExportDateRange>;
