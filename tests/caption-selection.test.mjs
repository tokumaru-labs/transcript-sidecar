import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseCaption } from '../src/caption-selection.js';
const en = {languageCode:'en', kind:'asr', vssId:'a.en'};
const ja = {languageCode:'ja', kind:'asr', vssId:'a.ja'};
test('uses current player captions even when English is first', () =>
  assert.equal(chooseCaption([en,ja], null, ja, en), 1));
test('respects English captions and explicit choices after list reorder', () => {
  assert.equal(chooseCaption([ja,en], null, en, ja), 1);
  assert.equal(chooseCaption([ja,en], en, ja), 1);
});
test('missing current language needs an explicit choice; no hint uses video default', () => {
  assert.equal(chooseCaption([en], null, ja, en), -1);
  assert.equal(chooseCaption([en,ja], null, null, ja), 1);
});
test('ambiguous list without a hint does not silently select English', () =>
  assert.equal(chooseCaption([en,ja], null, null, null), -1));
test('injected reader maps current player caption without changing it', async () => {
  const { readVideoMetadata } = await import('../src/youtube.js');
  const player = {
    getPlayerResponse: () => ({videoDetails:{videoId:'abc'},captions:{playerCaptionsTracklistRenderer:{captionTracks:[en,ja]}}}),
    getOption: () => ja
  };
  globalThis.location = new URL('https://www.youtube.com/watch?v=abc');
  globalThis.document = {title:'Example', getElementById: () => player, querySelector: () => null};
  globalThis.chrome = {scripting:{executeScript: async ({func}) => [{result:func()}]}};
  try {
    const data = await readVideoMetadata(1);
    assert.equal(chooseCaption(data.tracks, null, data.activeCaption, data.defaultCaption), 1);
  } finally {
    delete globalThis.chrome; delete globalThis.document; delete globalThis.location;
  }
});
