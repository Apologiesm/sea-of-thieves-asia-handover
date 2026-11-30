import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

type ParchmentPanelProps = {
  children: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, "children" | "className">;

export function ParchmentPanel({ children, className, ...rest }: ParchmentPanelProps) {
  return (
    <div className={cn("ds-parchment rounded-card border p-5 sm:p-6", className)} {...rest}>
      {children}
    </div>
  );
}
