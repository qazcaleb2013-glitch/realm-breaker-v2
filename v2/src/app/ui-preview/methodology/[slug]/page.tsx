import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getUnit } from "@/lib/methodology";
import { MethodologyUnit } from "@/components/methodology/methodology-unit";

export async function generateMetadata(props: PageProps<"/ui-preview/methodology/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const unit = getUnit(slug);
  return { title: unit ? unit.heading + "（預覽）" : "方法論（預覽）" };
}

export default async function Page(props: PageProps<"/ui-preview/methodology/[slug]">) {
  const { slug } = await props.params;
  if (!getUnit(slug)) notFound();
  return <MethodologyUnit slug={slug} basePath="/ui-preview/methodology" />;
}
