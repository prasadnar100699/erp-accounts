// frontend/src/features/general-ledger/hooks/useFooterPosition.ts
import { useState, useEffect, RefObject } from 'react';

export function useFooterPosition(
  mainRef: RefObject<HTMLDivElement>,
  footerRef: RefObject<HTMLDivElement>,
  isDesktop: boolean,
  sidebarWidth: number,
) {
  const [footerPos, setFooterPos] = useState<{ left: number; width: number; height: number }>({
    left: 0,
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: 64,
  });

  useEffect(() => {
    const updateFooter = () => {
      const main = mainRef.current;
      const footer = footerRef.current;
      if (!main) {
        const left = isDesktop ? sidebarWidth : 0;
        setFooterPos({
          left,
          width: window.innerWidth - left,
          height: footer?.offsetHeight ?? 64,
        });
        return;
      }
      const rect = main.getBoundingClientRect();
      setFooterPos({
        left: rect.left,
        width: rect.width,
        height: footer?.offsetHeight ?? 64,
      });
    };
    updateFooter();
    window.addEventListener('resize', updateFooter);
    return () => window.removeEventListener('resize', updateFooter);
  }, [isDesktop, sidebarWidth, mainRef, footerRef]);

  return footerPos;
}
