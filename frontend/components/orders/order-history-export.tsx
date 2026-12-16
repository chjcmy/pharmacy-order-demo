"use client";

import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "../ui/button";
import { orderExportDateRange, type OrderExportDateRange } from "../../lib/order-export-date-range";

async function downloadWorkbook({ from, to }: OrderExportDateRange) {
  const response = await fetch(`/api/members/pharmacy-order-export?${new URLSearchParams({ from, to })}`);
  if (response.status === 401) {
    window.location.replace("/account");
    return;
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(typeof error?.message === "string" ? error.message : "Excel 파일을 받지 못했어요.");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `onyu-orders-${from}_${to}.xlsx`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export default function OrderHistoryExport() {
  const [queryClient] = useState(() => new QueryClient());
  return <QueryClientProvider client={queryClient}><ExportForm /></QueryClientProvider>;
}

function ExportForm() {
  const id = useId();
  const { register, handleSubmit, formState: { errors } } = useForm<OrderExportDateRange>({
    resolver: zodResolver(orderExportDateRange),
    defaultValues: { from: "", to: "" },
  });
  const download = useMutation({ mutationFn: downloadWorkbook });
  const status = download.isPending ? "Excel 파일을 준비하고 있어요."
    : download.error?.message ?? (download.data ? "Excel 파일 다운로드를 시작했어요." : "");

  return (
    <form
      className="mx-[21px] mb-3 grid gap-2 rounded-lg border border-solid border-[var(--line)] p-3"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      noValidate
      onSubmit={handleSubmit(
        (range) => { if (!download.isPending) download.mutate(range); },
        () => download.reset(),
      )}
    >
      <h3 id={`${id}-title`} className="m-0 text-sm">결제 완료 내역</h3>
      <p id={`${id}-help`} className="small muted m-0">접수일 기준 · 한국 시간 · 최대 31일 · 두 날짜 필수</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,126px),1fr))] gap-2">
        <div className="min-w-0">
          <label htmlFor={`${id}-from`} className="mb-1 block text-xs">시작일</label>
          <input id={`${id}-from`} type="date" required {...register("from")}
            className="w-full min-w-0 p-2" aria-invalid={!!errors.from}
            aria-describedby={errors.from ? `${id}-from-error` : undefined} />
          {errors.from && <p id={`${id}-from-error`} className="m-0 text-xs text-destructive" role="alert">{errors.from.message}</p>}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${id}-to`} className="mb-1 block text-xs">종료일</label>
          <input id={`${id}-to`} type="date" required {...register("to")}
            className="w-full min-w-0 p-2" aria-invalid={!!errors.to}
            aria-describedby={errors.to ? `${id}-to-error` : undefined} />
          {errors.to && <p id={`${id}-to-error`} className="m-0 text-xs text-destructive" role="alert">{errors.to.message}</p>}
        </div>
      </div>
      <Button type="submit" disabled={download.isPending}>
        <Download size={16} aria-hidden="true" /> {download.isPending ? "다운로드 준비 중" : "Excel 다운로드"}
      </Button>
      <p className="small muted m-0 empty:absolute" role="status">{status}</p>
    </form>
  );
}
