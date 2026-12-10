import type { Metadata } from "next";
import { requireCoachPage } from "@/lib/coach-guard";
import { MethodologyIndex } from "@/components/methodology/methodology-index";

export const metadata: Metadata = { title: "方法論" };

export default async function Page() {
  await requireCoachPage();
  return <MethodologyIndex basePath="/coach/methodology" />;
}
