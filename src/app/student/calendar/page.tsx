import type { Metadata } from "next";
import { CalendarBoard } from "@/components/calendar-board";

export const metadata: Metadata = { title: "行事曆" };

export default function CalendarPage() {
  return <CalendarBoard />;
}
