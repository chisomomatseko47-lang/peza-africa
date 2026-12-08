import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ScrollStripProps {
  children: ReactNode;
  /** Accessible name for the scrolling region. */
  label: string;
  className?: string;
  /** Classes for the inner flex row (gap, padding). */
  rowClassName?: string;
  /** Colour the edge fade blends into. Must match the background behind the strip. */
  fadeFrom?: string;
}

/**
 * Horizontal, swipeable row for phones.
 * - A trailing spacer guarantees the last item never sits flush against (or under) the right edge:
 *   browsers drop end padding on overflowing flex rows, which is what clipped pills before.
 * - A soft right-edge fade hints that the row scrolls.
 */
export default function ScrollStrip({ children, label, className, rowClassName, fadeFrom = "from-slate-50" }: ScrollStripProps) {
  return (
    <div className={cn("relative", className)}>
      <div
        role="region"
        aria-label={label}
        className={cn(
          "no-scrollbar flex snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-px-3",
          "after:block after:w-6 after:shrink-0 after:content-['']",
          rowClassName,
        )}
      >
        {children}
      </div>
      <div aria-hidden className={cn("pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l to-transparent", fadeFrom)} />
    </div>
  );
}
