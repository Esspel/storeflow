export function SkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:rounded-[var(--cds-border-radius-xsm)] focus:bg-[var(--cds-semantic-color-interactive-primary-background)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--cds-semantic-color-interactive-primary-text)] focus:shadow-lg"
    >
      Hoppa till innehåll
    </a>
  );
}
