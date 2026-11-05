import type { Metadata } from "next";
import { StudentBoard } from "@/components/student-board";

export const metadata: Metadata = {
  title: "今日課表",
};

export default function StudentPage() {
  return <StudentBoard />;
}
