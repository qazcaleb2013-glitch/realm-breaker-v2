import { notFound } from "next/navigation";
import { LoginDesign } from "@/components/login-preview/designs";
import { LOGIN_DESIGNS } from "@/components/login-preview/meta";
import { PreviewBar } from "@/components/login-preview/shell";

export const dynamicParams = false;

export function generateStaticParams() {
  return LOGIN_DESIGNS.map((d) => ({ n: String(d.n) }));
}

export default async function Page({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const num = Number(n);
  if (!Number.isInteger(num) || num < 1 || num > 10) notFound();
  return (
    <>
      <PreviewBar n={num} />
      <LoginDesign n={num} />
    </>
  );
}
