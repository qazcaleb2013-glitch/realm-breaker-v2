import type { Metadata } from "next";
import { NewsBoard } from "@/components/news-board";

export const metadata: Metadata = { title: "訓練新聞" };

export default function CoachNewsPage() {
  return <NewsBoard role="coach" />;
}
