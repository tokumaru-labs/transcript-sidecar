import { buildReadableTranscript } from './text.js';
import { safeFilename } from './files.js';
import { translate } from './i18n.js';

// Print a separate, local page so a floating panel never prints its YouTube host.
export function printTranscript(input) {
  const sheet = window.open('', '_blank');
  if (!sheet) throw new Error(translate('export.popupBlocked'));
  sheet.opener = null;
  const doc = sheet.document;
  doc.documentElement.lang = document.documentElement.lang;
  doc.title = safeFilename(input.title);
  const style = doc.createElement('style');
  style.textContent = `
    @page { size: A4; margin: 20mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font: 11pt/1.85 "Segoe UI","Yu Gothic",sans-serif; color: #20283a; background:#f3f5f9; }
    nav { text-align:center; padding: 18px; }
    button { font: inherit; padding: 7px 24px; color:white; background:#b21c43; border:0; border-radius:10px; cursor:pointer; }
    article { background:white; max-width:210mm; margin:0 auto 40px; padding: min(20mm,6vw); overflow-wrap:anywhere; }
    header { border-bottom: 1px solid #d5dae2; padding-bottom: 1em; color:#536176; font-size:10pt; break-inside:avoid; }
    strong { color:#b21c43; letter-spacing:.13em; font-size:9pt; }
    h1 { font-size:19pt; line-height:1.45; margin:.4em 0; color:#192238; }
    p { orphans: 3; widows: 3; white-space: pre-wrap; }
    @media print { nav { display:none; } article { margin:0; padding:0; max-width:none; } body { background:white; } }
  `;
  doc.head.append(style);
  function add(parent, tag, text) {
    const el = doc.createElement(tag);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  }
  const nav = add(doc.body, 'nav');
  const button = add(nav, 'button', translate('export.printAgain'));
  button.addEventListener('click', () => sheet.print());
  const article = add(doc.body, 'article');
  const header = add(article, 'header');
  add(header, 'strong', 'TRANSCRIPT SIDECAR');
  add(header, 'h1', input.title);
  if (input.url) add(header, 'div', input.url);
  if (input.trackLabel) add(header, 'div', input.trackLabel);
  for (const paragraph of buildReadableTranscript(input.cues).split(/\n\n+/)) {
    add(article, 'p', paragraph);
  }
  sheet.focus();
  sheet.print();
}
