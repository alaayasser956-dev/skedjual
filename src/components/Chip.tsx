import type { ReactNode } from "react";

/** Pill button for picking an option in a form. */
export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex min-h-10 max-w-full items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-secondary"
      }`}
    >
      {children}
    </button>
  );
}
