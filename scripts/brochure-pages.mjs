// Brochure flipbook: renders the brochure PDF into page images for /brochure.
//   node scripts/brochure-pages.mjs [path/to/brochure.pdf]
// Run locally whenever the brochure PDF changes, then commit public/assets/docs/ and
// public/assets/brochure/pages/. Needs poppler (pdftoppm) and ImageMagick (convert) on this
// machine; the Vercel build does not run it.
//
// Why images instead of rendering the PDF in the browser: the first pages appear after
// ~0.5 MB instead of the whole 7 MB PDF plus a 1.5 MB PDF engine, and phones don't have to
// rasterise every page. The PDF itself stays the download (full quality, selectable text).
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PDF = join(root, 'public/assets/docs/Alphapine-Aromatics-Brochure.pdf');
const OUT = join(root, 'public/assets/brochure/pages');
// book: shown in the flipbook · zoom: "Zoom" reader · thumb: "Pages" grid
const SIZES = { book: [1400, 84], zoom: [2400, 84], thumb: [260, 80] };

const src = process.argv[2] ? resolve(process.argv[2]) : PDF;
if (src !== PDF) copyFileSync(src, PDF);

const tmp = mkdtempSync(join(tmpdir(), 'brochure-'));
try {
  execFileSync('pdftoppm', ['-png', '-scale-to-x', String(SIZES.zoom[0]), '-scale-to-y', '-1', PDF, join(tmp, 'p')], { stdio: ['ignore', 'ignore', 'ignore'] });
  const pngs = readdirSync(tmp).filter(f => f.endsWith('.png')).sort();
  if (!pngs.length) throw new Error('pdftoppm produced no pages');
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  pngs.forEach((f, i) => {
    const n = String(i + 1).padStart(2, '0');
    for (const [kind, [w, q]] of Object.entries(SIZES)) {
      execFileSync('convert', [join(tmp, f), '-resize', `${w}x`, '-strip', '-quality', String(q), '-define', 'webp:method=6', join(OUT, `p${n}-${kind}.webp`)]);
    }
  });
  writeFileSync(join(OUT, 'pages.json'), JSON.stringify({ pages: pngs.length }) + '\n');
  console.log(`${pngs.length} pages → public/assets/brochure/pages/`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
