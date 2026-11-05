import Image from "next/image";

/**
 * Realm Breaker molten mark (4-point star + twin rings), alpha-cut — no badge frame.
 * variant="dark" for the black login screen, "light" (default) for in-app headers.
 */
export function BrandMark({
  size = 28,
  className = "",
  priority = false,
  variant = "light",
}: {
  size?: number;
  className?: string;
  priority?: boolean;
  variant?: "light" | "dark";
}) {
  return (
    <Image
      src={variant === "dark" ? "/realm-breaker-mark-dark.png" : "/realm-breaker-mark-transparent.png"}
      alt="Realm Breaker"
      width={size}
      height={size}
      className={className}
      priority={priority}
    />
  );
}
