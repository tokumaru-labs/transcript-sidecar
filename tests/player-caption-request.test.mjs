import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { fetchPlayerCaptionRequest, readPlayerCaptionRequest } from '../src/player-caption-request.js';
import { loadCaptionTrack } from '../src/captions.js';

const videoId = 'member-video';
const baseUrl = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=en&kind=asr`;
const signedUrl = baseUrl + '&fmt=json3&signature=private-signature&pot=private-token';
const track = { vssId: 'a.en', trackIdentity: 'a.en', languageCode: 'en', kind: 'asr', baseUrl };
const selected = { videoId, trackIdentity: track.vssId, languageCode: 'en', kind: 'asr' };
const captionBody = JSON.stringify({ events: [{ tStartMs: 1000, dDurationMs: 2000,
  segs: [{ utf8: 'A caption the member can see.' }] }] });

function fixture(overrides = {}) {
  const requests = [];
  const response = { videoDetails: { videoId }, playabilityStatus: { status: 'OK' },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: [track] } } };
  const location = { href: `https://www.youtube.com/watch?v=${videoId}` };
  const resources = [{ initiatorType: 'xmlhttprequest', name: signedUrl, startTime: 9000 }];
  const context = {
    URL, AbortSignal, Date, selected, location,
    document: { getElementById: () => ({ getPlayerResponse: () => response }) },
    performance: { getEntriesByType: () => resources, now: () => 10000 },
    fetch: async (url, options) => {
      requests.push({ url, options });
      if (overrides.onFetch) return overrides.onFetch({ url, options, response, location });
      return { ok: true, status: 200, text: async () => captionBody };
    }
  };
  overrides.setup?.({ response, location, resources, context });
  const run = () => vm.runInNewContext(`(${readPlayerCaptionRequest.toString()})(selected)`, context);
  return { run, requests, context };
}

test('serialized MAIN-world function replays the exact signed player URL with existing login', async () => {
  const f = fixture();
  const result = await f.run();
  assert.equal(result.body, captionBody);
  assert.equal(result.ok, true);
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].url, signedUrl);
  assert.equal(f.requests[0].options.credentials, 'include');
  assert.equal(f.requests[0].options.redirect, 'error');
  assert.ok(f.requests[0].options.signal);
  assert.doesNotMatch(JSON.stringify(result), /private-token|private-signature|timedtext/);
});

const rejected = [
  ['different video', url => url.replace(videoId, 'other-video')],
  ['different language', url => url.replace('lang=en', 'lang=ja')],
  ['manual track instead of ASR', url => url.replace('&kind=asr', '')],
  ['different named track', url => url + '&name=other'],
  ['translated captions', url => url + '&tlang=ja'],
  ['live segment only', url => url + '&seq=1'],
  ['alternate live segment key', url => url + '&sq=1'],
  ['timeline segment only', url => url + '&tseq=1'],
  ['duplicate identity parameter', url => url + '&lang=ja'],
  ['untrusted host', url => url.replace('www.youtube.com', 'youtube.com.attacker.example')],
  ['insecure transport', url => url.replace('https:', 'http:')],
  ['embedded credentials', url => url.replace('https://', 'https://user:secret@')],
  ['nonstandard port', url => url.replace('.com/', '.com:444/')],
  ['other endpoint', url => url.replace('/api/timedtext', '/api/other')],
  ['expired signature', url => url + '&expire=1'],
  ['malformed expiry', url => url + '&expire=not-a-date']
];
for (const [name, transform] of rejected) test(`does not fetch ${name}`, async () => {
  const f = fixture({ setup: ({ resources }) => { resources[0].name = transform(signedUrl); } });
  assert.equal((await f.run()).ok, false);
  assert.equal(f.requests.length, 0);
});

for (const name of ['own fetch probe', 'old resource', 'future resource', 'no timing entry',
  'duplicate vssId', 'ambiguous track selector', 'missing player identity', 'unavailable membership', 'page changed']) {
  test(`fails closed for ${name}`, async () => {
    const f = fixture({ setup: ({ resources, response, location }) => {
      const tracks = response.captions.playerCaptionsTracklistRenderer.captionTracks;
      if (name === 'own fetch probe') resources[0].initiatorType = 'fetch';
      if (name === 'old resource') resources[0].startTime = -3600000;
      if (name === 'future resource') resources[0].startTime = 11000;
      if (name === 'no timing entry') resources.length = 0;
      if (name === 'duplicate vssId') tracks.push({ ...track });
      if (name === 'ambiguous track selector') tracks.push({ ...track, vssId: 'other-identity' });
      if (name === 'missing player identity') delete response.videoDetails.videoId;
      if (name === 'unavailable membership') response.playabilityStatus.status = 'LOGIN_REQUIRED';
      if (name === 'page changed') location.href = 'https://www.youtube.com/watch?v=other-video';
    } });
    assert.equal((await f.run()).ok, false);
    assert.equal(f.requests.length, 0);
  });
}

test('drops a response after YouTube SPA navigation', async () => {
  const f = fixture({ onFetch: async ({ location }) => {
    location.href = 'https://www.youtube.com/watch?v=other-video';
    return { ok: true, status: 200, text: async () => captionBody };
  } });
  const result = await f.run();
  assert.equal(result.errorCode, 'video-context-changed');
  assert.equal(result.body, '');
});

test('drops a response if the live selected track changes identity', async () => {
  const f = fixture({ onFetch: async ({ response }) => {
    response.captions.playerCaptionsTracklistRenderer.captionTracks = [{ ...track, vssId: '.en', kind: '' }];
    return { ok: true, status: 200, text: async () => captionBody };
  } });
  assert.equal((await f.run()).body, '');
});

test('network exceptions never expose signed URLs or auth tokens', async () => {
  const f = fixture({ onFetch: async () => { throw Error('Request failed: ' + signedUrl); } });
  const result = await f.run();
  assert.equal(result.ok, false);
  assert.doesNotMatch(JSON.stringify(result), /private-token|private-signature|timedtext/);
});

test('tries recent unique requests first, with a maximum of three requests', async () => {
  const f = fixture({ setup: ({ resources }) => {
    for (let i = 1; i < 8; i++) resources.push({ ...resources[0], name: signedUrl + '&attempt=' + i, startTime: 9000 + i });
  }, onFetch: async () => ({ ok: false, status: 403, text: async () => { throw Error('Must not read denial body'); } }) });
  assert.equal((await f.run()).ok, false);
  assert.equal(f.requests.length, 3);
  assert.ok(f.requests[0].url.endsWith('attempt=7'));
});

test('wrapper rejects stale selected identities before page injection', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw Error('No network expected'); });
  const result = await fetchPlayerCaptionRequest({ tabId: 1, track, availableTracks: [], expectedVideoIdentity: videoId });
  assert.equal(result.ok, false);
});

test('caption loader recovers member captions while preserving ordinary successful requests', async () => {
  const oldChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome');
  const oldFetch = globalThis.fetch;
  const f = fixture();
  let injected = 0;
  Object.defineProperty(globalThis, 'chrome', { configurable: true, value: { scripting: {
    executeScript: async ({ func, args, world, target }) => {
      assert.equal(world, 'MAIN');
      assert.equal(target.tabId, 5);
      if (func.name === 'readPlayerCaptionRequest') {
        injected++;
        f.context.selected = args[0];
        return [{ result: await f.run() }];
      }
      return [{ result: { ok: true, status: 200, body: '' } }];
    }
  } } });
  try {
    globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '' });
    const input = { tabId: 5, track, availableTracks: [track], expectedVideoIdentity: videoId };
    const result = await loadCaptionTrack(input);
    assert.equal(result.method, 'player-request-timed-text');
    assert.equal(result.cues[0].text, 'A caption the member can see.');
    assert.doesNotMatch(result.diagnostics.join('\n'), /private-token|private-signature/);
    assert.equal(injected, 1);
    globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => captionBody });
    assert.equal((await loadCaptionTrack(input)).method, 'extension-timed-text');
    assert.equal(injected, 1, 'existing successful acquisition must not probe player requests');
  } finally {
    globalThis.fetch = oldFetch;
    if (oldChrome) Object.defineProperty(globalThis, 'chrome', oldChrome);
    else delete globalThis.chrome;
  }
});
