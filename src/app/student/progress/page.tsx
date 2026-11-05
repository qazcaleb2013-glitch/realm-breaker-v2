import type { Metadata } from "next";
import { ProgressBoard } from "@/components/progress-board";

export const metadata: Metadata = {
  title: "進度",
};

export default function ProgressPage() {
  return <ProgressBoard />;
}
