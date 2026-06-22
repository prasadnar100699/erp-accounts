import React, { useState, useRef, useEffect } from 'react';

interface DropdownFilterProps {
  label: string;
  options: { label: string; value: any }[];
  value: any;
  onChange: (value: any) => void;
  clearable?: boolean;
  className?: string;
  minWidth?: string;
  renderValue?: (value: any) => React.ReactNode;
}

export const DropdownFilter: React.FC<DropdownFilterProps> = ({
  label,
  options,
  value,
  onChange,
  clearable = true,
  className = '',
  minWidth = '180px',
  renderValue,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={ref} className={`relative ${className}`} style={{ minWidth }}>
      <button
        type="button"
        className={`flex items-center justify-between w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-sm text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all ${open ? 'ring-2 ring-blue-500/20 border-blue-400' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">
          {value !== undefined && value !== null && value !== ''
            ? renderValue
              ? renderValue(value)
              : options.find((o) => o.value === value)?.label || label
            : label}
        </span>
        <svg className={`ml-2 w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
      </button>
      {open && (
        <div className="absolute left-0 mt-2 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-lg z-50 animate-fadeIn" style={{ minWidth }}>
          <ul className="max-h-60 overflow-auto py-1">
            {clearable && (
              <li>
                <button
                  className="w-full text-left px-4 py-2 text-xs text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                  onClick={() => { onChange(undefined); setOpen(false); }}
                >
                  Clear Filter
                </button>
              </li>
            )}
            {options.map((option) => (
              <li key={option.value}>
                <button
                  className={`w-full text-left px-4 py-2 text-xs rounded transition-colors ${value === option.value ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-semibold' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'}`}
                  onClick={() => { onChange(option.value); setOpen(false); }}
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default DropdownFilter;
