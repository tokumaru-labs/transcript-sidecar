import { buildReadableTranscript, formatTimestamp } from './text.js';
import { safeFilename } from './files.js';
import { createWordDocument } from './word-document.js';

// Only project the public fields. Track objects contain temporary YouTube request URLs.
export function exportInput(state) {
  const track = state.tracks[state.selectedTrackIndex] || {};
  const id = state.videoIdentity;
  return {
    title: state.videoTitle,
    url: /^[\w-]{11}$/.test(id) ? 'https://www.youtube.com/watch?v=' + id : '',
    trackLabel: track.label || '',
    languageCode: track.languageCode || '',
    cues: state.cues.map(({ startMs, durationMs, text }) => ({ startMs, durationMs, text }))
  };
}

function milliseconds(number) {
  return Number.isFinite(number) ? Math.max(0, Math.round(number)) : 0;
}

function subtitleTime(ms, separator) {
  const two = n => String(Math.floor(n)).padStart(2, '0');
  const s = Math.floor(ms / 1000);
  return [two(s / 3600), two(s / 60 % 60), two(s % 60)].join(':')
    + separator + String(ms % 1000).padStart(3, '0');
}

// Some transcript sources give only start times. Never put inferred times in raw data exports.
export function subtitleRows(cues) {
  const rows = cues.map(cue => ({
    start: milliseconds(cue.startMs),
    duration: milliseconds(cue.durationMs),
    text: cue.text
  })).sort((a, b) => a.start - b.start);
  let nextStart;
  for (let i = rows.length - 1; i >= 0; --i) {
    const row = rows[i];
    if (rows[i + 1]?.start > row.start) nextStart = rows[i + 1].start;
    row.end = row.duration ? row.start + row.duration : (nextStart ?? row.start + 3000);
  }
  return rows;
}

function subtitles(cues, vtt) {
  const time = value => subtitleTime(value, vtt ? '.' : ',');
  const blocks = subtitleRows(cues).map(({ start, end, text }, i) => {
    // SRT readers may print HTML entities verbatim. Break markup with a zero-width
    // space only before possible tags; leave normal ampersands and comparisons alone.
    const plain = text.replace(/[\r\n]+/g, ' ');
    const line = vtt
      ? plain.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      : plain.replace(/<(?=\/?[A-Za-z!][^<>]*>)/g, '<\u200b');
    return (vtt ? '' : (i + 1) + '\n') + time(start) + ' --> ' + time(end) + '\n' + line;
  });
  const body = blocks.join('\n\n') + '\n\n';
  return vtt ? 'WEBVTT\n\n' + body : body.replaceAll('\n', '\r\n');
}

export function csvCell(text) {
  // Quoting alone does not stop spreadsheet apps from treating a caption as a formula.
  if (/^[\s\u0000-\u001f\u200b-\u200f\ufeff]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)) {
    text = "'" + text;
  }
  return '"' + text.replaceAll('"', '""') + '"';
}

function csv(cues) {
  const rows = cues.map(({ startMs, durationMs, text }, i) =>
    [i + 1, milliseconds(startMs), milliseconds(durationMs) || '', csvCell(text)].join(','));
  return '\ufeffindex,start_ms,duration_ms,text\r\n' + rows.join('\r\n') + '\r\n';
}

function mdLiteral(text) {
  return text.replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}\[\]()<>|~#^$&=]/g, '\\$&');
}

function notes(input, obsidian) {
  const { title, url, trackLabel, languageCode, cues } = input;
  const lines = [];
  if (obsidian) {
    // Double-quoted scalars keep punctuation and embedded line breaks inside the value.
    lines.push('---', 'title: ' + JSON.stringify(title), 'source: ' + JSON.stringify(url),
      'language: ' + JSON.stringify(languageCode), 'tags: [youtube, transcript]', '---', '');
  }
  lines.push('# ' + mdLiteral(title), '');
  if (url) lines.push('Source: ' + url, '');
  if (trackLabel) lines.push('Captions: ' + mdLiteral(trackLabel), '');
  lines.push('## Transcript', '');
  for (const cue of cues) {
    const start = milliseconds(cue.startMs);
    const stamp = formatTimestamp(start);
    const label = obsidian && url
      ? '[' + stamp + '](' + url + '&t=' + Math.floor(start / 1000) + 's)'
      : '**' + stamp + '**';
    lines.push('- ' + label + ' ' + mdLiteral(cue.text));
  }
  return lines.join('\n') + '\n';
}

export function createExport(format, input) {
  if (!input.cues.length) throw new Error('保存する字幕がありません');
  const base = safeFilename(input.title);
  const file = (suffix, content, mime) => ({
    name: base + suffix,
    blob: new Blob([content], { type: mime + ';charset=utf-8' })
  });
  switch (format) {
    case 'txt': return file('.txt', buildReadableTranscript(input.cues), 'text/plain');
    case 'md': return file('.timed.md', notes(input, false), 'text/markdown');
    case 'obsidian': return file('.obsidian.md', notes(input, true), 'text/markdown');
    case 'docx': return { name: base + '.docx', blob: createWordDocument(input) };
    case 'csv': return file('.csv', csv(input.cues), 'text/csv');
    case 'srt': return file('.srt', subtitles(input.cues, false), 'application/x-subrip');
    case 'vtt': return file('.vtt', subtitles(input.cues, true), 'text/vtt');
    case 'json': return file('.json', JSON.stringify(input, null, 2) + '\n', 'application/json');
    default: throw new RangeError('Unknown file format');
  }
}
