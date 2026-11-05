import type { Metadata } from "next";
import { SettingsBoard } from "@/components/settings-board";

export const metadata: Metadata = { title: "設定" };

export default function SettingsPage() {
  return <SettingsBoard />;
}
