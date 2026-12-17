import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", {
  variants: {
    tone: {
      default: "border-transparent bg-secondary text-secondary-foreground",
      good: "border-transparent bg-safe/10 text-safe",
      ok: "border-transparent bg-primary/10 text-primary",
      weak: "border-transparent bg-mid/15 text-mid",
      bad: "border-transparent bg-high/10 text-high",
      muted: "border-border bg-muted text-muted-foreground",
      outline: "border-border text-foreground",
    },
  },
  defaultVariants: { tone: "default" },
});

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export const Badge = ({ className, tone, ...props }: BadgeProps) => (
  <span className={cn(badgeVariants({ tone }), className)} {...props} />
);
