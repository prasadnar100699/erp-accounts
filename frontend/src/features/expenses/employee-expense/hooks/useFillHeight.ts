import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Returns a ref and a pixel height for antd Table `scroll.y`, so the table body
 * fills the viewport down to the bottom and the horizontal scrollbar + pagination
 * stay pinned at the bottom of the screen.
 * reserve = table header + pagination + horizontal scrollbar (~100px).
 */
export function useFillHeight(reserve = 100, bottomGap = 8) {
  const ref = useRef<HTMLDivElement>(null);
  const [y, setY] = useState(400);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    setY(Math.max(200, Math.floor(window.innerHeight - top - reserve - bottomGap)));
  }, [reserve, bottomGap]);

  useLayoutEffect(() => {
    measure();
  });

  useEffect(() => {
    window.addEventListener('resize', measure);
    const ro = new ResizeObserver(measure); // filter bar wrapping, etc.
    ro.observe(document.body);
    return () => {
      window.removeEventListener('resize', measure);
      ro.disconnect();
    };
  }, [measure]);

  return { ref, y };
}