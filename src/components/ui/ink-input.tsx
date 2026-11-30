import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const inkFieldClass = "ds-ink-field";

export function InkInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(inkFieldClass, className)} {...rest} />;
}
