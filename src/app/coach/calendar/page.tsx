import type { Metadata } from "next";
import { CoachCalendar } from "@/components/coach-calendar";

export const metadata: Metadata = { title: "教練行事曆" };

export default function CoachCalendarPage() {
  return <CoachCalendar />;
}
