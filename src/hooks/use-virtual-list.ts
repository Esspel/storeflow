import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Simple virtual list for scrollable containers with roughly fixed row heights.
 * Renders only the visible slice + overscan rows to keep DOM element count low.
 */
export function useVirtualList<T>(items: T[], rowHeight = 56, overscan = 5) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const syncHeight = () => setContainerHeight(el.clientHeight || 600);
    syncHeight();
    window.addEventListener("resize", syncHeight);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(syncHeight);
      ro.observe(el);
    }
    return () => {
      window.removeEventListener("resize", syncHeight);
      ro?.disconnect();
    };
  }, []);

  // Nollställ scroll när listinnehållet byts helt (t.ex. vybyte/vecka/filter)
  const prevItemsRef = useRef<T[]>(items);
  useEffect(() => {
    if (prevItemsRef.current !== items) {
      prevItemsRef.current = items;
      setScrollTop(0);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    }
  }, [items]);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);
  const maxStart = Math.max(0, items.length - 1);
  const startIndex = Math.min(
    Math.max(0, Math.floor(scrollTop / rowHeight) - overscan),
    maxStart,
  );
  const endIndex = Math.min(
    items.length,
    Math.ceil((scrollTop + containerHeight) / rowHeight) + overscan,
  );

  return {
    scrollRef,
    onScroll,
    visibleItems: items.slice(startIndex, endIndex),
    paddingTop: startIndex * rowHeight,
    paddingBottom: Math.max(0, (items.length - endIndex) * rowHeight),
  };
}
