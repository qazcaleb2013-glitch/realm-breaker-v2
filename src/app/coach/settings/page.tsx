import type { Metadata } from "next";
import { CoachSettings } from "@/components/coach-settings";

export const metadata: Metadata = { title: "設定" };

export default function CoachSettingsPage() {
  return <CoachSettings />;
}
