import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[var(--cds-border-radius-sm)] bg-[var(--cds-semantic-color-background-subtle)]",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
