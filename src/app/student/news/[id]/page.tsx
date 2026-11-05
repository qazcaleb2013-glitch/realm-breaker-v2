import { Suspense } from "react";
import type { Metadata } from "next";
import { NewsDetail } from "@/components/news-detail";

export const metadata: Metadata = { title: "新聞內容" };

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NewsDetail role="student" id={id} />;
}

export default function StudentNewsDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Detail params={params} />
    </Suspense>
  );
}
