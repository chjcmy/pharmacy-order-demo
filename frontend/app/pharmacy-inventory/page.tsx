import type { Metadata } from "next";
import Workspace from "../../components/workspace";

export const metadata: Metadata = { title: "약국 재고 · 온유" };

export default function PharmacyInventoryPage() {
  return <Workspace view="pharmacy-inventory" />;
}
