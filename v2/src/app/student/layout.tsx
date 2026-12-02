import { Shell } from "@/components/shell";

export default function StudentLayout({ children }: LayoutProps<"/student">) {
  return <Shell role="student">{children}</Shell>;
}
