// frontend/src/features/general-ledger/hooks/useResizableColumns.ts
import { useState, useRef, useEffect, useCallback } from 'react';
import { COLS_KEY, DEFAULT_COL_PREFS } from '../constants';
import type { ColPrefs } from '../types';

export function useResizableColumns() {
  const [colPrefs, setColPrefs] = useState<ColPrefs>(() => {
    try {
      const v = localStorage.getItem(COLS_KEY);
      if (!v) return DEFAULT_COL_PREFS;
      const parsed = JSON.parse(v) as Partial<ColPrefs>;
      return {
        ...DEFAULT_COL_PREFS,
        ...parsed,
        widths: { ...DEFAULT_COL_PREFS.widths, ...(parsed.widths ?? {}) },
      };
    } catch {
      return DEFAULT_COL_PREFS;
    }
  });

  const colPrefsRef = useRef(colPrefs);
  useEffect(() => {
    colPrefsRef.current = colPrefs;
    localStorage.setItem(COLS_KEY, JSON.stringify(colPrefs));
  }, [colPrefs]);

  const onStartColResize = useCallback(
    (colKey: keyof ColPrefs['widths']) => (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = colPrefsRef.current.widths[colKey];

      const onMove = (ev: MouseEvent) => {
        const w = Math.max(60, startWidth + (ev.clientX - startX));
        setColPrefs((p) => ({ ...p, widths: { ...p.widths, [colKey]: w } }));
      };
      const onUp = () => {
        localStorage.setItem(COLS_KEY, JSON.stringify(colPrefsRef.current));
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    },
    [],
  );

  const headerStyleFor = useCallback(
    (key: keyof ColPrefs['widths']) => ({
      width: colPrefs.widths[key],
      minWidth: colPrefs.widths[key],
    }),
    [colPrefs],
  );

  return { colPrefs, setColPrefs, onStartColResize, headerStyleFor };
}
