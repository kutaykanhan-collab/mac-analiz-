import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", {
  variants: {
    tone: {
      default: "border-transparent bg-secondary text-secondary-foreground",
      good: "border-win/30 bg-win/15 text-win",
      ok: "border-primary/30 bg-primary/10 text-primary",
      weak: "border-warn/30 bg-warn/15 text-warn",
      bad: "border-loss/30 bg-loss/15 text-loss",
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
