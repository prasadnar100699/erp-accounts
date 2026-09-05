// frontend/src/features/general-ledger/hooks/useResizableSidebar.ts
import { useState, useRef, useEffect, useCallback } from 'react';
import { SIDEBAR_KEY } from '../constants';

export function useResizableSidebar() {
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const v = localStorage.getItem(SIDEBAR_KEY);
    return v ? Number(v) : 320;
  });
  const sidebarWidthRef = useRef(sidebarWidth);

  useEffect(() => {
    sidebarWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  const onStartResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidthRef.current;

    const onMove = (ev: MouseEvent) => {
      const w = Math.max(240, Math.min(600, startWidth + (ev.clientX - startX)));
      setSidebarWidth(w);
      sidebarWidthRef.current = w;
    };
    const onUp = () => {
      localStorage.setItem(SIDEBAR_KEY, String(sidebarWidthRef.current));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, []);

  return { sidebarWidth, onStartResize };
}
