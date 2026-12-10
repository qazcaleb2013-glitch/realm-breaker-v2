import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireCoachPage } from "@/lib/coach-guard";
import { getUnit } from "@/lib/methodology";
import { MethodologyUnit } from "@/components/methodology/methodology-unit";

export async function generateMetadata(props: PageProps<"/coach/methodology/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const unit = getUnit(slug);
  return { title: unit ? unit.heading : "方法論" };
}

export default async function Page(props: PageProps<"/coach/methodology/[slug]">) {
  await requireCoachPage();
  const { slug } = await props.params;
  if (!getUnit(slug)) notFound();
  return <MethodologyUnit slug={slug} basePath="/coach/methodology" />;
}
