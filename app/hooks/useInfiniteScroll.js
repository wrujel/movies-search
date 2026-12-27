import { useCallback, useEffect, useRef } from "react";

export function useInfiniteScroll({
  onLoadMore,
  enabled = true,
  rootMargin = "400px",
}) {
  const callbackRef = useRef(onLoadMore);
  const observerRef = useRef(null);
  const nodeRef = useRef(null);

  useEffect(() => {
    callbackRef.current = onLoadMore;
  }, [onLoadMore]);

  const attach = useCallback(
    (node) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      nodeRef.current = node;
      if (!node || !enabled) return;
      const observer = new IntersectionObserver(
        async (entries) => {
          if (!entries[0]?.isIntersecting) return;
          await callbackRef.current?.();
          // Observers only report *changes*. A cached page can load without
          // `enabled` ever rendering as false, so nothing re-attaches us; if the
          // sentinel is still in range no further entry would fire. Re-observing
          // forces a fresh one.
          if (observerRef.current !== observer) return;
          observer.unobserve(node);
          observer.observe(node);
        },
        { rootMargin }
      );
      observer.observe(node);
      observerRef.current = observer;
    },
    [enabled, rootMargin]
  );

  useEffect(() => {
    return () => observerRef.current?.disconnect();
  }, []);

  return attach;
}
