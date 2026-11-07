import type { Metadata } from "next";
import { SettingsBoard } from "@/components/settings-board";

export const metadata: Metadata = { title: "我的" };

export default function SettingsPage() {
  return <SettingsBoard />;
}
