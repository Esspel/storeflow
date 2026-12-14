import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--cds-border-radius-xsm)] text-sm font-semibold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cds-semantic-color-stroke-highlight)] focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-[0.55] disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--cds-semantic-color-interactive-primary-background)] text-[var(--cds-semantic-color-interactive-primary-text)] hover:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.1)] active:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.2)]",
        destructive:
          "bg-[var(--cds-semantic-color-interactive-destructive-background)] text-[var(--cds-semantic-color-interactive-destructive-text)] hover:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.1)] active:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.2)]",
        outline:
          "border border-[var(--cds-semantic-color-interactive-outlined-stroke)] bg-[var(--cds-semantic-color-interactive-outlined-background)] text-[var(--cds-semantic-color-interactive-outlined-text)] hover:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.1)] active:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.2)]",
        secondary:
          "bg-[var(--cds-semantic-color-interactive-secondary-background)] text-[var(--cds-semantic-color-interactive-secondary-text)] hover:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.1)] active:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.2)]",
        ghost:
          "border border-[var(--cds-semantic-color-interactive-subtle-stroke)] bg-[var(--cds-semantic-color-interactive-subtle-background)] text-[var(--cds-semantic-color-text-primary)] hover:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.1)] active:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.2)]",
        link: "text-[var(--cds-semantic-color-text-highlight)] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-[var(--touch-target-height)] min-h-[var(--touch-target-height)] px-4 py-3",
        sm: "h-[var(--touch-target-height-sm)] min-h-[var(--touch-target-height-sm)] px-3 text-xs",
        lg: "h-10 px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
