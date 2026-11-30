import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type CardProps = {
  children: ReactNode;
  className?: string;
};

export function Card({ children, className }: CardProps) {
  return (
    <div
      className={cn(
        "ds-parchment rounded-card border p-5 sm:p-6",
        className,
      )}
    >
      {children}
    </div>
  );
}
