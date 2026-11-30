import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function LedgerTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto sm:overflow-x-visible", className)}>
      <table className="ds-ledger">{children}</table>
    </div>
  );
}
