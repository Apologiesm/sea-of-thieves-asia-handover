import { cn } from "@/lib/utils";

export function RopeDivider({ className }: { className?: string }) {
  return <hr aria-hidden="true" className={cn("ds-rope", className)} />;
}
