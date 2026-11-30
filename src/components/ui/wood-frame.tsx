import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function WoodFrame({ children, className, ...rest }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div className={cn("ds-wood rounded-card border border-[#6b5337]/60 p-5 sm:p-6", className)} {...rest}>
      {children}
    </div>
  );
}
