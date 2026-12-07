import type { Metadata } from "next";
import "./globals.css";
import "./utilities.css";
import { PharmacyOrderStoreProvider } from "../components/pharmacy-order-store-provider";
export const metadata: Metadata = {
  title: "온유 · 약국 발주 워크스페이스",
  description:
    "가상 품목으로 확인하는 발주, 처리 이력, 근거 기반 원인 분석 데모",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body><PharmacyOrderStoreProvider>{children}</PharmacyOrderStoreProvider></body>
    </html>
  );
}
