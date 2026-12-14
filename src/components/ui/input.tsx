import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-[var(--touch-target-height)] min-h-[var(--touch-target-height)] w-full rounded-[var(--cds-border-radius-xsm)] border border-[var(--cds-semantic-color-interactive-control-stroke)] bg-[var(--cds-semantic-color-interactive-control-background)] px-3 py-2 text-base text-[var(--cds-semantic-color-interactive-control-text)] shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-[var(--cds-semantic-color-text-primary)] placeholder:text-[var(--cds-semantic-color-text-secondary)] focus-visible:outline-2 focus-visible:outline-[var(--cds-semantic-color-stroke-highlight)] focus-visible:border-[var(--cds-semantic-color-stroke-highlight)] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
