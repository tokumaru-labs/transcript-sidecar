import test from 'node:test';
import assert from 'node:assert/strict';
import { createExport, exportInput, subtitleRows } from '../src/export-formats.js';

const example = {
  videoIdentity: 'xYz-456_123',
  videoTitle: 'テスト <foo> & "声" / #1',
  videoUrl: 'https://www.youtube.com/watch?v=xYz-456_123&list=private',
  tracks: [{ label: '日本語', languageCode: 'ja', baseUrl: 'private', other: 'private' }],
  selectedTrackIndex: 0,
  cues: [
    { startMs: 100, durationMs: 1109, text: 'Café & 紅茶 <A>', extra: 'private' },
    { startMs: 2400, durationMs: 0, text: '字幕をそのまま。' },
    { startMs: 4212, durationMs: 600, text: 'よく聞いて。' },
    { startMs: 3601623, durationMs: 0, text: '=1+2, "緑茶"' }
  ]
};
const input = exportInput(example);
const content = (fmt, data = input) => createExport(fmt, data).blob.text();

test('SRT has one block per cue, literal ampersands and no active formatting tags', async () => {
  const text = await content('srt');
  assert.ok(text.startsWith('1\r\n00:00:00,100 --> 00:00:01,209\r\nCafé & 紅茶 '));
  assert.ok(!text.includes('<A>'));
  assert.equal(text.split('\r\n')[2].replaceAll('\u200b', ''), example.cues[0].text);
  assert.ok(text.includes('2\r\n00:00:02,400 --> 00:00:04,212'));
  assert.ok(text.includes('4\r\n01:00:01,623 --> 01:00:04,623'));
  assert.equal(text.trim().split('\r\n\r\n').length, 4);
});

test('WebVTT protects literal markup and preserves millisecond timestamps', async () => {
  const text = await content('vtt');
  assert.ok(text.startsWith('WEBVTT\n\n00:00:00.100 --> 00:00:01.209\nCafé &amp; 紅茶 &lt;A&gt;'));
  assert.ok(text.includes('01:00:01.623 --> 01:00:04.623'));
  assert.ok(!text.includes('\r'));
});

test('inference uses next strictly later cue or three seconds, without changing the input', () => {
  const cues = [{ startMs: 1234, durationMs: 0 }, { startMs: 250, durationMs: 0 },
    { startMs: 250, durationMs: 0 }, { startMs: 1200, durationMs: 205 }];
  const rows = subtitleRows(cues);
  assert.deepEqual(rows.map(row => [row.start, row.end]), [[250, 1200], [250, 1200], [1200, 1405], [1234, 4234]]);
  assert.equal(cues[0].startMs, 1234);
  assert.equal(cues[0].durationMs, 0);
});

test('CSV is BOM-prefixed, escapes quotes and neutralizes formulas, JSON preserves the source', async () => {
  const csvBytes = new Uint8Array(await createExport('csv', input).blob.arrayBuffer());
  assert.deepEqual([...csvBytes.slice(0, 3)], [239, 187, 191]);
  const csv = await content('csv');
  assert.ok(csv.includes('4,3601623,,"\'=1+2, ""緑茶"""\r\n'));
  const texts = ['   -1', '\t+1', '@sum', '＝1', '\u200b=1'];
  const unsafe = { cues: texts.map(text => ({ startMs: 0, durationMs: 0, text })) };
  const escaped = await content('csv', unsafe);
  for (const t of texts) assert.ok(escaped.includes(",\"'" + t + '"'));
  const json = JSON.parse(await content('json'));
  assert.equal(json.cues[3].text, '=1+2, "緑茶"');
  assert.equal(json.cues[1].durationMs, 0);
  assert.equal(json.languageCode, 'ja');
});

test('Markdown is timestamped, Obsidian includes quoted properties and canonical seek links', async () => {
  const notes = await content('obsidian');
  assert.ok(notes.startsWith('---\ntitle: ' + JSON.stringify(example.videoTitle)));
  assert.ok(notes.includes('[1:00:01](https://www.youtube.com/watch?v=xYz-456_123&t=3601s)'));
  assert.ok(notes.includes('tags: [youtube, transcript]'));
  const markdown = await content('md');
  assert.ok(markdown.includes('## Transcript'));
  assert.ok(markdown.includes('**00:02** 字幕をそのまま。'));
  assert.ok(!markdown.includes('<foo>'));
  assert.ok(!(await content('obsidian', { ...input, url: '' })).includes('](http'));
});

test('all download types omit request metadata, sanitize names and reject empty input', async () => {
  for (const format of ['txt','md','obsidian','csv','vtt','srt','json','docx']) {
    const result = createExport(format, input);
    assert.doesNotMatch(result.name, /[\\/:*?"<>|]/);
    assert.doesNotMatch(await result.blob.text(), /private/);
    assert.throws(() => createExport(format, { ...input, cues: [] }));
  }
});

test('DOCX is a real ZIP with a Unicode WordprocessingML body', async () => {
  const file = createExport('docx', input);
  const data = Buffer.from(await file.blob.arrayBuffer());
  assert.equal(data.readUInt32LE(0), 0x04034b50);
  assert.equal(data.readUInt32LE(data.length - 22), 0x06054b50);
  assert.ok(data.includes('word/document.xml'));
  assert.ok(data.includes('テスト &lt;foo&gt; &amp; "声" / #1'));
  assert.ok(data.includes('字幕をそのまま。'));
});
