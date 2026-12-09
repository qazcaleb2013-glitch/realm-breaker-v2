import { Shell } from "@/components/shell";

export default function CoachLayout({ children }: LayoutProps<"/coach">) {
  return <Shell role="coach">{children}</Shell>;
}
