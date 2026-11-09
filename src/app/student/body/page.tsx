import type { Metadata } from "next";
import { BodyBoard } from "@/components/body-board";

export const metadata: Metadata = {
  title: "體組成",
};

export default function BodyPage() {
  return <BodyBoard />;
}
