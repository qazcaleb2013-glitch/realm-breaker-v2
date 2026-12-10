import type { Metadata } from "next";
import { MethodologyIndex } from "@/components/methodology/methodology-index";

export const metadata: Metadata = { title: "方法論（預覽）" };

export default function Page() {
  return <MethodologyIndex basePath="/ui-preview/methodology" />;
}
