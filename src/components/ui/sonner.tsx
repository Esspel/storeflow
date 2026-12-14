import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-[var(--cds-semantic-color-background-elevated)] group-[.toaster]:text-[var(--cds-semantic-color-text-primary)] group-[.toaster]:border-[var(--cds-semantic-color-stroke-subtle)] group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-[var(--cds-semantic-color-text-secondary)]",
          actionButton:
            "group-[.toast]:bg-[var(--cds-semantic-color-interactive-primary-background)] group-[.toast]:text-[var(--cds-semantic-color-interactive-primary-text)]",
          cancelButton:
            "group-[.toast]:bg-[var(--cds-semantic-color-background-subtle)] group-[.toast]:text-[var(--cds-semantic-color-text-primary)]",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
