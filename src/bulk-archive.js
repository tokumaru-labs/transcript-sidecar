import { createExport, csvCell } from './export-formats.js';
import { zipParts } from './zip.js';

export const formats = {
  md: 'Markdown', obsidian: 'Obsidian', txt: 'TXT', docx: 'Word (.docx)',
  srt: 'SRT', vtt: 'VTT', csv: 'CSV', json: 'JSON'
};

export function cleanName(title) {
  const text = String(title || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, '_')
    .replace(/\s+/g, ' ').replace(/^\.+/u, '').trim();
  return Array.from(text).slice(0, 54).join('').trim().replace(/[. ]+$/, '') || 'Transcript';
}

export function fileName(item, index, format) {
  const extension = format === 'obsidian' ? 'obsidian.md' : format;
  return String(index + 1).padStart(3, '0') + '_' + cleanName(item.title) + '.' + extension;
}

export function countRows(rows) {
  const counts = { saved: 0, skipped: 0, failed: 0, stopped: 0 };
  for (const row of rows) counts[row.status]++;
  return counts;
}

function buildReports(title, format, rows, label) {
  const counts = countRows(rows);
  const csv = ['index,title,url,status,reason,filename,cues,language'];
  const lines = ['Transcript Sidecar  /  ' + title.replace(/[\r\n]/g, ' '), formats[format], '',
    ...Object.keys(counts).map(s => label(s) + '  ' + counts[s]), ''];
  for (const [i, row] of rows.entries()) {
    const reason = row.reason ? label(row.reason) : '';
    csv.push([i + 1, csvCell(row.item.title), csvCell(row.item.url || ''), row.status,
      csvCell(reason), csvCell(row.filename || ''), row.cues || 0, csvCell(row.language || '')].join(','));
    lines.push([String(i + 1).padStart(3, '0'), label(row.status),
      (row.filename || row.item.title).replace(/[\r\n]/g, ' '), reason].filter(Boolean).join('  '));
  }
  return [['_videos.csv', '\ufeff' + csv.join('\r\n') + '\r\n'],
    ['_export_report.txt', '\ufeff' + lines.join('\r\n') + '\r\n']];
}

export function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}

// One request at a time. Only a positive user selection reaches this queue.
// Finishing a partial batch still produces the inventory, including pending rows.
export async function buildArchive({ items, title, format, load, signal, delay = 0,
  onProgress = () => {}, label = key => key }) {
  if (!items.length || !Object.hasOwn(formats, format)) throw new Error('Invalid batch');
  const parts = [];
  const rows = [];
  let stopped;
  for (const [index, item] of items.entries()) {
    if (stopped || signal.aborted) {
      rows.push({ item, status: 'stopped', reason: stopped || 'cancelled' });
      continue;
    }
    onProgress(index, item, rows);
    try {
      if (index && delay) await pause(delay, signal);
      signal.throwIfAborted();
      const { input, skip } = await load(item, signal);
      signal.throwIfAborted();
      if (skip) {
        rows.push({ item, status: 'skipped', reason: skip });
        continue;
      }
      if (!input?.cues?.length || (item.url && input.url !== item.url)) throw new Error('mismatch');
      const file = createExport(format, input);
      const filename = fileName(item, index, format);
      const bytes = new Uint8Array(await file.blob.arrayBuffer());
      parts.push([filename, bytes]);
      rows.push({ item, status: 'saved', filename, cues: input.cues.length, language: input.languageCode });
    } catch (error) {
      const reason = ['mismatch','noBody','formatError','limited','timedOut','invalidFile'].includes(error.message)
        ? error.message : 'networkError';
      if (reason === 'limited') stopped = 'limited';
      rows.push({ item, status: signal.aborted ? 'stopped' : 'failed',
        reason: signal.aborted ? 'cancelled' : reason });
    }
  }
  const reports = buildReports(title, format, rows, label);
  const blob = zipParts([...parts, ...reports]);
  return { name: cleanName(title) + '_transcripts.zip', blob, rows, counts: countRows(rows) };
}
