import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex min-h-[27px] items-center rounded-[var(--cds-border-radius-full)] border px-[var(--cds-spacing-sm)] py-[var(--cds-spacing-2xsm)] text-sm font-semibold leading-[var(--cds-semantic-typography-body-line-height-sm)] transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-[var(--cds-semantic-color-background-brand-primary)] text-[var(--cds-semantic-color-text-brand-on-primary)] shadow hover:bg-[var(--cds-semantic-color-background-brand-primary)]",
        secondary:
          "border-[var(--cds-semantic-color-stroke-strong)] bg-[var(--cds-semantic-color-background-subtle)] text-[var(--cds-semantic-color-text-secondary)] hover:bg-[var(--cds-semantic-color-background-subtle)]",
        destructive:
          "border-transparent bg-[var(--cds-semantic-color-interactive-destructive-background)] text-[var(--cds-semantic-color-interactive-destructive-text)] shadow hover:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.1)]",
        outline:
          "border-[var(--cds-semantic-color-stroke-strong)] bg-transparent text-[var(--cds-semantic-color-text-primary)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
