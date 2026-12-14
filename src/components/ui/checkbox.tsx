import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check } from "@/components/icons";

import { cn } from "@/lib/utils";

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      "grid place-content-center peer h-3.5 w-3.5 shrink-0 rounded-[var(--cds-border-radius-2xsm)] border border-[var(--cds-semantic-color-interactive-control-stroke)] bg-[var(--cds-semantic-color-interactive-control-background)] shadow-xs cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--cds-semantic-color-stroke-highlight)] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-[var(--cds-semantic-color-interactive-control-background-selection-on)] data-[state=checked]:text-[var(--cds-semantic-color-interactive-control-indicator-on)]",
      className,
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator className={cn("grid place-content-center text-current")}>
      <Check className="h-2.5 w-2.5 stroke-[2.5]" />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
