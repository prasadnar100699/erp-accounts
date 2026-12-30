#!/usr/bin/env python3
"""Run from E:\\accounts after patch_ap_filters.py."""
import pathlib

p = pathlib.Path('frontend/src/features/ap/components/ApPageLayout.tsx')
raw = p.read_bytes().decode('utf-8')
eol = '\r\n' if '\r\n' in raw else '\n'
s = raw.replace('\r\n', '\n')

def span(start, end):
    i = s.find(start)
    j = s.find(end, i + 1)
    if i < 0 or j < 0:
        raise SystemExit(f'Anchor not found: {start}\nNothing was changed.')
    return i, j

def rep(old, new):
    global s
    if s.count(old) != 1:
        raise SystemExit(f'Anchor not found: {old}\nNothing was changed.')
    s = s.replace(old, new)

i, j = span('const CSS = `', '` + Object.entries(ROW_COLORS)')
s = s[:i] + '''const CSS = `
  .ap-body > .ant-table-wrapper .ant-table-body { height: var(--ap-y); max-height: var(--ap-y) !important; }
  .ap-body > .ant-table-wrapper .ant-table-pagination { margin: 6px 12px !important; }
''' + s[j:]

i, j = span('  // Fill from wherever', '  return (\n')
s = s[:i] + '''  // Table rows get the window height left below the filters, less header and pagination.
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const fit = () => {
      const y = window.innerHeight - body.getBoundingClientRect().top - 95;
      body.style.setProperty('--ap-y', `${Math.max(200, y)}px`);
    };
    const observer = new ResizeObserver(fit); // filter bar wrapping, totals loading
    Array.from(body.parentElement!.children).forEach((el) => observer.observe(el));
    window.addEventListener('resize', fit);
    fit();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);

''' + s[j:]

rep("import React, { useLayoutEffect, useRef, useState } from 'react';",
    "import React, { useLayoutEffect, useRef } from 'react';")
rep("<div ref={ref} style={{", "<div style={{")
rep("height: height ?? '100%',", "height: '100%',")
rep("<div className=\"ap-body\" style={{ flex: 1, minHeight: 0, overflow: 'hidden',",
    "<div ref={bodyRef} className=\"ap-body\" style={{ flex: 1, minHeight: 0, overflow: 'auto',")

p.write_bytes(s.replace('\n', eol).encode('utf-8'))
print('updated', p)