// Brochure flipbook page — rendered by the build to dist/brochure.html (served at /brochure).
// Design and controls come from the supplied Alphapine-Aromatics-Flipbook HTML; the page images
// are made from the PDF by scripts/brochure-pages.mjs. "Download Brochure" buttons link here.
import { ver } from './templates.mjs';
import { site } from './data/site.mjs';

export const brochure = {
  pdf: 'assets/docs/Alphapine-Aromatics-Brochure.pdf',
  fileName: 'Alphapine-Aromatics-Brochure.pdf',
  // section label per page (bottom bar, page grid)
  sections: ['Cover', 'About Alphapine', '01 The Plant at a Glance · 02 Safety', '03 Products & Specifications',
    '09 Global Sourcing & Supply', '10 Packaging · 11 Why Alphapine', '12 Contact · Traceability',
    'Gallery · 06 Tank Farm', 'Gallery · 06 Tank Farm', 'Gallery · 06 PCC Room', 'Gallery · 07 QC Lab',
    'Gallery · 07 QC Lab', 'Gallery · 08 Finished Goods & Campus', 'Gallery · Origins · Back cover'],
};

const icon = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  pages: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  zoom: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M11 8v6M8 11h6"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

// pages: [{ book, zoom, thumb }] relative to the site root (with ?v=), pdfVer / pdfBytes from the build
export function renderBrochure({ pages, pdfVer, pdfBytes }) {
  const pdf = `${brochure.pdf}?v=${pdfVer}`;
  const n = pages.length;
  const config = JSON.stringify({ pages, sections: brochure.sections, pdf }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Brochure — Alphapine &amp; Aromatics Pvt. Ltd.</title>
<meta name="description" content="Flip through the Alphapine &amp; Aromatics brochure — plant, safety, products and specifications, sourcing, packaging and gallery — or download it as a PDF.">
<link rel="canonical" href="${site.url}/brochure">
<link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" as="image" href="${pages[0].book}">
<link rel="stylesheet" href="assets/css/fonts.css${ver('fonts')}">
<link rel="stylesheet" href="assets/brochure/flipbook.css${ver('flipCss')}">
<script>window.BROCHURE = ${config};</script>
<script src="assets/brochure/vendor/page-flip.min.js${ver('flipLib')}" defer></script>
<script src="assets/brochure/flipbook.js${ver('flipJs')}" defer></script>
</head>
<body>
<noscript><div class="nojs"><p>The page-turning brochure needs JavaScript.</p><p><a href="${pdf}" download="${brochure.fileName}">Download the brochure (PDF, ${mb(pdfBytes)})</a> · <a href="./">Back to the website</a></p></div></noscript>

<div id="loader" role="status">
 <img src="assets/brochure/logo-loader.png" alt="" width="65" height="54">
 <div class="h">Opening the <em>catalogue.</em></div>
 <div class="bar"><i id="lbar"></i></div>
 <div class="p" id="lp">Preparing pages</div>
 <div class="err" id="lerr"></div>
</div>

<header class="top">
 <div class="brand"><a class="back" href="./" aria-label="Back to the website" title="Back to the website">${icon.back}</a><a class="brand" href="./" title="Alphapine &amp; Aromatics — home"><img src="assets/brochure/logo-mark.png" alt="Alphapine &amp; Aromatics" width="32" height="26"><div class="t"><span class="n">Alphapine &amp; <em>Aromatics</em></span><span class="e">Aroma Chemicals &amp; Essential Oils · Brochure</span></div></a></div>
 <div class="tools">
  <button class="tb" id="bThumbs" title="All pages (G)">${icon.pages}<span class="l">Pages</span></button>
  <button class="tb" id="bRead" title="Read at full size (Z)">${icon.zoom}<span class="l">Zoom</span></button>
  <button class="tb" id="bFull" title="Fullscreen (F)">${icon.full}<span class="l">Fullscreen</span></button>
  <a class="tb primary" id="bDl" href="${pdf}" download="${brochure.fileName}" type="application/pdf" title="Download the brochure — high-quality PDF, ${mb(pdfBytes)}">${icon.dl}<span class="l">PDF</span><small>${mb(pdfBytes)}</small></a>
 </div>
</header>

<main class="stage" id="stage" aria-label="Brochure, ${n} pages">
 <div id="bookWrap" class="hidden">
  <button class="edge-nav prev" id="ePrev" aria-label="Previous page"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
  <div id="bookShift"><div id="book"></div></div>
  <button class="edge-nav next" id="eNext" aria-label="Next page"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
 </div>
</main>

<div class="hint" id="hint">Drag a page corner · or use ← → keys</div>

<footer class="bot">
 <div class="nav">
  <button class="circ" id="bFirst" aria-label="First page"><svg viewBox="0 0 24 24"><path d="M17 5l-7 7 7 7M7 5v14"/></svg></button>
  <button class="circ" id="bPrev" aria-label="Previous page"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
  <div class="ind" id="ind" aria-live="polite"><b>01</b> / ${String(n).padStart(2, '0')}</div>
  <button class="circ" id="bNext" aria-label="Next page"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  <button class="circ" id="bLast" aria-label="Last page"><svg viewBox="0 0 24 24"><path d="M7 5l7 7-7 7M17 5v14"/></svg></button>
 </div>
 <div class="track" id="track"><div class="rail"></div><div class="fill" id="fill"></div><div class="ticks" id="ticks"></div><div class="lbl" id="tlbl">01</div></div>
 <div class="sec" id="sec">${brochure.sections[0]}</div>
</footer>

<section class="ov" id="ovThumbs" aria-hidden="true" aria-label="All pages">
 <div class="ovh"><div class="ti">All <em>pages</em><small>${n} pages</small></div><button class="tb" data-close>${icon.close}<span class="l">Close</span></button></div>
 <div class="scroll"><div class="grid" id="grid"></div></div>
</section>

<section class="ov" id="ovRead" aria-hidden="true" aria-label="Read at full size">
 <div class="ovh"><div class="ti" id="readTi">Read <em>closer</em></div><div class="tools"><button class="tb" id="bZoomMore">${icon.zoom}<span class="l" id="zl">Enlarge</span></button><button class="tb" data-close>${icon.close}<span class="l">Close</span></button></div></div>
 <div class="scroll" id="readScroll"><div class="read" id="read"></div></div>
</section>
</body>
</html>
`;
}
