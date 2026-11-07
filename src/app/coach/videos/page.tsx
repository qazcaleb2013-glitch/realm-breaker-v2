import type { Metadata } from "next";
import { CoachVideos } from "@/components/coach-videos";

export const metadata: Metadata = { title: "影片" };

export default function CoachVideosPage() {
  return <CoachVideos />;
}
