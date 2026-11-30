"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

type BrassButtonProps = {
  children: ReactNode;
  variant?: "brass" | "wood";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;

export function BrassButton({ children, className, variant = "brass", type = "button", ...rest }: BrassButtonProps) {
  return (
    <button
      type={type}
      className={cn(variant === "brass" ? "ds-brass-button" : "ds-wood-button", className)}
      {...rest}
    >
      {children}
    </button>
  );
}
