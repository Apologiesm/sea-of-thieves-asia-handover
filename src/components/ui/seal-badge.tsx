import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SealBadge({ children, tone = "wax", className }: { children: ReactNode; tone?: "wax" | "brass" | "sea"; className?: string }) {
  return (
    <span className={cn("ds-seal", tone === "brass" && "ds-seal--brass", tone === "sea" && "ds-seal--sea", className)}>
      {children}
    </span>
  );
}
