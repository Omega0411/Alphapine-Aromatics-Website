// Product data sheet as CSV — the same rows as the "The full data sheet" table on each product page.
// The build writes one file per product (dist/assets/data/datasheets/<slug>.csv); the page links to it.
import { createHash } from 'node:crypto';

const CAT = { mfg: 'Manufactured', qa: 'Quality Assured' };

// quote every cell; neutralise spreadsheet formulas (=, +, @, or a leading "-" that is not a number)
const cell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+@\t\r]/.test(s) || /^-(?![\d.])/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export function datasheetCsv(p) {
  const head = ['Product', 'CAS', 'Category', 'Parameter', 'Value', 'Method'];
  const rows = p.sheet.map(([param, value, method]) => [p.name, p.cas, CAT[p.cat] || p.cat, param, value, method]);
  // UTF-8 BOM so Excel shows °, α, ≈ correctly; CRLF line endings
  return '﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export const datasheetFile = (p) => `alphapine-${p.slug}-datasheet.csv`;
export const datasheetVersion = (p) => createHash('sha256').update(datasheetCsv(p)).digest('hex').slice(0, 10);
