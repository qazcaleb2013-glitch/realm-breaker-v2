import type { Metadata } from "next";
import { CalendarBoard } from "@/components/calendar-board";

export const metadata: Metadata = { title: "月曆" };

export default function CalendarPage() {
  return <CalendarBoard />;
}
