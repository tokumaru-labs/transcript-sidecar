import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  parseJson3CaptionBody,
  parseVttCaptionBody
} from '../src/caption-parsers.js';
import {
  buildMarkdownTranscript,
  buildPlainTranscript,
  buildReadableTranscript,
  buildTimestampTranscript
} from '../src/text.js';

const root = new URL('../', import.meta.url);

test('caption acquisition order keeps both timed-text routes first', async () => {
  const source = await readFile(new URL('src/captions.js', root), 'utf8');
  const start = source.indexOf('async function loadCaptionTrackSilently(');
  const acquisition = source.slice(start, source.indexOf('\nasync function ', start));

  const extensionIndex = acquisition.indexOf('fetchTimedTextFromExtension');
  const pageIndex = acquisition.indexOf('fetchTimedTextFromPage');
  const playerIndex = acquisition.indexOf('readPlayerCues');
  const silentIndex = acquisition.indexOf('fetchSilentTranscriptPanelFromPage');
  const alternatePlayerIndex = acquisition.indexOf(
    'fetchAlternatePlayerCaptionFromPage'
  );
  const legacyDomIndex = acquisition.indexOf('readRenderedTranscript(tabId)');
  const modernDomIndex = acquisition.indexOf('readRenderedTranscriptV2(tabId)');

  assert.ok(extensionIndex >= 0);
  assert.ok(extensionIndex < pageIndex);
  assert.ok(pageIndex < playerIndex);
  assert.ok(playerIndex < silentIndex);
  assert.ok(silentIndex < alternatePlayerIndex);
  assert.ok(alternatePlayerIndex < legacyDomIndex);
  assert.ok(legacyDomIndex < modernDomIndex);
});

test('caption acquisition contains no automatic page clicks or expansion', async () => {
  const source = await readFile(new URL('src/youtube.js', root), 'utf8');

  assert.doesNotMatch(source, /\.click\s*\(/);
  assert.doesNotMatch(source, /#expand/);
  assert.doesNotMatch(source, /show transcript/i);
  assert.doesNotMatch(source, /文字起こし/);
});

test('caption results fail closed across SPA identity changes', async () => {
  const appSource = await readFile(new URL('src/app.js', root), 'utf8');
  const youtubeSource = await readFile(new URL('src/youtube.js', root), 'utf8');
  const captionsSource = await readFile(new URL('src/captions.js', root), 'utf8');

  assert.match(appSource, /readCurrentVideoIdentity/);
  assert.match(appSource, /currentVideoIdentity !== expectedVideoIdentity/);
  assert.match(youtubeSource, /yt-navigate-start/);
  assert.match(youtubeSource, /video-context-changed/);
  assert.match(captionsSource, /dom-fallback:skipped-unverifiable-track/);
});

test('manifest permissions remain exactly scoped to YouTube Side Panel use', async () => {
  const manifest = JSON.parse(
    await readFile(new URL('manifest.json', root), 'utf8')
  );

  assert.deepEqual(manifest.permissions, ['scripting', 'sidePanel']);
  assert.deepEqual(manifest.host_permissions, [
    'https://www.youtube.com/*',
    'https://youtube.com/*',
    'https://m.youtube.com/*'
  ]);
  assert.equal(manifest.version, '0.7.0');
  assert.deepEqual(manifest.web_accessible_resources, [{
    resources: ['sidepanel.html'], matches: manifest.host_permissions
  }]);
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.name, '__MSG_extensionName__');
  assert.equal(manifest.description, '__MSG_extensionDescription__');
});

test('English and Japanese store summaries are packaged and within limit', async () => {
  const en = JSON.parse(
    await readFile(new URL('_locales/en/messages.json', root), 'utf8')
  );
  const ja = JSON.parse(
    await readFile(new URL('_locales/ja/messages.json', root), 'utf8')
  );

  assert.equal(en.extensionName.message, 'Transcript Sidecar');
  assert.equal(ja.extensionName.message, 'Transcript Sidecar');
  assert.ok(en.extensionDescription.message.length <= 132);
  assert.ok(ja.extensionDescription.message.length <= 132);
  assert.match(en.extensionDescription.message, /Side Panel/);
  assert.match(ja.extensionDescription.message, /サイドパネル/);
});

test('existing JSON3 and WebVTT caption parsing remains intact', () => {
  assert.deepEqual(parseJson3CaptionBody(JSON.stringify({
    events: [{
      tStartMs: 1000,
      dDurationMs: 2000,
      segs: [{ utf8: 'Hello ' }, { utf8: 'world' }]
    }]
  })), [
    { startMs: 1000, durationMs: 2000, text: 'Hello world' }
  ]);

  assert.deepEqual(parseVttCaptionBody([
    'WEBVTT',
    '',
    '00:01.000 --> 00:03.000',
    'Hello world'
  ].join('\n')), [
    { startMs: 1000, durationMs: 2000, text: 'Hello world' }
  ]);
});

test('existing copy and export formats remain intact', () => {
  const cues = [
    { startMs: 1000, durationMs: 1000, text: 'Hello' },
    { startMs: 2200, durationMs: 1000, text: 'world.' }
  ];

  assert.equal(buildPlainTranscript(cues), 'Hello world.');
  assert.equal(buildReadableTranscript(cues), 'Hello world.');
  assert.equal(
    buildTimestampTranscript(cues),
    '[00:01] Hello\n[00:02] world.'
  );
  assert.match(buildMarkdownTranscript({
    title: 'Video',
    url: 'https://www.youtube.com/watch?v=test',
    trackLabel: 'English',
    languageCode: 'en',
    cues
  }), /# Video[\s\S]*Captions: English \(en\)[\s\S]*Hello world\./);
});

test('JP and EN UI dictionaries and persistence remain functional', async () => {
  const saved = new Map();
  globalThis.localStorage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value)
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { languages: ['ja-JP'], language: 'ja-JP' }
  });
  globalThis.document = { documentElement: { lang: '' } };

  const i18n = await import('../src/i18n.js');
  assert.equal(i18n.getLanguage(), 'ja');
  assert.equal(i18n.translate('button.copyPlain'), '全文をコピー');

  i18n.setLanguage('en');
  assert.equal(i18n.translate('button.copyPlain'), 'Copy full transcript');
  assert.equal(saved.get('transcriptSidecar.uiLanguage'), 'en');
  assert.equal(document.documentElement.lang, 'en');

  i18n.setLanguage('ja');
  assert.equal(i18n.translate('button.copyPlain'), '全文をコピー');
  assert.equal(document.documentElement.lang, 'ja');
});
