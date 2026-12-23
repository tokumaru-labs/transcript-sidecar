import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArchive, formats } from '../src/bulk-archive.js';
import { collectionTarget, openCollection, continueCollection, loadPublicTranscript,
  readPageObject, verifiedCaptionURL, parseListing } from '../src/bulk-youtube.js';

const signal = new AbortController().signal;
const ids = ['abcTest0001','abcTest0002','abcTest0003','abcTest0004'];
const items = ids.map((id, i) => ({ id, title: i === 0 ? '=1+2 / 例題' : '同名の動画', url: 'https://www.youtube.com/watch?v=' + id }));
const asInput = item => ({ title: item.title, url: item.url, trackLabel: '日本語', languageCode: 'ja',
  cues: [{ startMs: 250, durationMs: 5200, text: 'おはようございます。' }] });
const context = { client: { clientName: 'WEB' } };
function page(data, player = {}) {
  return '<script>var ytInitialData = ' + JSON.stringify(data) + '; var ytInitialPlayerResponse = '
    + JSON.stringify(player) + ';var config = ' + JSON.stringify({ INNERTUBE_CONTEXT: context }) + ';</script>';
}
const video = index => ({ lockupViewModel: { contentId: ids[index], contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
  metadata: { lockupMetadataViewModel: { title: { content: items[index].title } } } } });
const next = token => ({ continuationItemViewModel: {
  continuationCommand: { innertubeCommand: { continuationCommand: { token } } }
} });
const fetchStub = (t, fn) => t.mock.method(globalThis, 'fetch', async (url, init) => {
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  assert.equal(new URL(url).origin, 'https://www.youtube.com');
  const result = fn(url, init.body && JSON.parse(init.body));
  return new Response(typeof result === 'string' ? result : JSON.stringify(result));
});

test('only supported collection links, normalized channels and list IDs', () => {
  assert.equal(collectionTarget(items[0].url), null);
  assert.equal(collectionTarget('https://www.youtube.com.bad/@NASA/videos'), null);
  assert.equal(collectionTarget('https://www.youtube.com/playlist?list=xx%26foo=1'), null);
  assert.equal(collectionTarget(items[0].url + '&list=abc&index=4').path, '/playlist?list=abc');
  assert.equal(collectionTarget('https://www.youtube.com/@NASA/streams').section, 'streams');
  assert.equal(collectionTarget('https://www.youtube.com/channel/UC123').section, 'videos');
});

test('read JSON as data including braces, quotes and untrusted trailing scripts', () => {
  const data = { a: '"} test {', nested: [{ a: 2 }] };
  assert.deepEqual(readPageObject(page(data) + 'throw 1;', /var ytInitialData = /), data);
  assert.equal(readPageObject('a={constructor:alert(1)}', /a=/), null);
});

test('follow the nested playlist continuation, not the page token or recommendations', async t => {
  const list = 'PL456';
  const tab = { selected: true, content: { sectionListRenderer: { contents: [
    { itemSectionRenderer: { targetId: list, contents: [video(0), next('inside')] } },
    { itemSectionRenderer: { targetId: 'recommended', contents: [video(3)] } },
    next('outside')
  ] } } };
  const data = { contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: tab }] } },
    metadata: { playlistMetadataRenderer: { title: '検証用' } },
    alerts: [{ alertWithButtonRenderer: { text: { simpleText: '1 unavailable' } } }] };
  fetchStub(t, (url, fields) => {
    if (!fields) return page(data);
    assert.equal(fields.continuation, 'inside');
    return { onResponseReceivedActions: [{ appendContinuationItemsAction: {
      targetId: list, continuationItems: [video(1), video(2)]
    } }] };
  });
  const feed = await openCollection(collectionTarget('https://www.youtube.com/playlist?list=PL456'), signal);
  assert.equal(feed.notice, '1 unavailable');
  assert.deepEqual(feed.items.map(item => item.id), [ids[0]]);
  assert.deepEqual((await continueCollection(feed, signal)).map(item => item.id), ids.slice(1, 3));
  assert.equal(feed.token, '');
});

test('deduplicates videos and supports legacy playlist rows, shorts and channel continuations', () => {
  const parsed = parseListing([{ richItemRenderer: { content: video(0) } }, video(0),
    { playlistVideoRenderer: { videoId: ids[1], isPlayable: false } },
    { richItemRenderer: { content: { shortsLockupViewModel: {
      onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: ids[2] } } }
    } } } }, { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'more' } } } }]);
  assert.deepEqual(parsed.items.map(x => x.id), ids.slice(0, 3));
  assert.equal(parsed.items[1].unavailable, true);
  assert.equal(parsed.token, 'more');
});

test('a missing playlist header never authorizes a conflicting legacy list or target ID', async t => {
  const list = 'PLexpected';
  const renderer = { playlistId:'PLother', contents:[video(0)] };
  const section = { targetId:'PLother', contents:[{playlistVideoListRenderer:renderer}] };
  const tab = { selected:true, content:{sectionListRenderer:{contents:[{itemSectionRenderer:section}]}} };
  fetchStub(t, () => page({ contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer:tab}]}} }));
  const open = () => openCollection(collectionTarget('https://www.youtube.com/playlist?list=' + list), signal);
  await assert.rejects(open(), /mismatch/);
  section.targetId = list;
  await assert.rejects(open(), /mismatch/);
  section.targetId = 'PLother';
  renderer.playlistId = list;
  await assert.rejects(open(), /mismatch/);
  section.targetId = 'playlist-video-list';
  assert.deepEqual((await open()).items.map(i => i.id), [ids[0]]);
  renderer.playlistId = 'PLother';
  assert.throws(() => parseListing(section.contents, list), /mismatch/);
});

test('fails closed on wrong playlist and repeated continuation', async t => {
  const feed = { token: 'again', context, seen: new Set(), target: { kind:'playlist', list:'correct' } };
  let targetId = 'wrong';
  fetchStub(t, () => ({ onResponseReceivedActions: [{ appendContinuationItemsAction:
    { targetId, continuationItems: [video(1), next('again')] } }] }));
  await assert.rejects(continueCollection(feed, signal), /mismatch/);
  targetId = 'correct';
  await assert.rejects(continueCollection(feed, signal), /formatError/);
});

test('no request to an unrelated host or a different video', async t => {
  for (const baseUrl of ['https://other.invalid/api/timedtext?v=' + ids[0],
    'https://www.youtube.com/api/timedtext?v=' + ids[0] + '&v=' + ids[1],
    'https://www.youtube.com/api/timedtext?v=' + ids[2]]) {
    assert.throws(() => verifiedCaptionURL({ baseUrl }, ids[0]), /mismatch/);
  }
  fetchStub(t, () => page({}, { playabilityStatus: { status: 'OK' }, videoDetails: { videoId: ids[1] } }));
  await assert.rejects(loadPublicTranscript(items[0], signal), /mismatch/);
});

test('default transcript requires a matching video; no captions and sign-in are skipped', async t => {
  const player = { playabilityStatus: {status:'OK'}, videoDetails: { videoId: ids[0] } };
  const data = { updateEngagementPanelContentCommand: { contentSourcePanelIdentifier: {tag:'PAmodern_transcript_view'},
    globalConfiguration: {params: 'temp'} } };
  let returned = ids[0];
  fetchStub(t, (url, fields) => fields ? { content: { videoId: returned,
    transcriptSegmentViewModel: { timestamp: '0:02', simpleText: '一行目' } } } : page(data, player));
  const result = await loadPublicTranscript(items[0], signal);
  assert.equal(result.input.cues[0].startMs, 2000);
  returned = ids[1];
  await assert.rejects(loadPublicTranscript(items[0], signal), /mismatch/);
  delete data.updateEngagementPanelContentCommand;
  assert.equal((await loadPublicTranscript(items[0], signal)).skip, 'noCaptions');
  player.playabilityStatus.status = 'LOGIN_REQUIRED';
  assert.equal((await loadPublicTranscript(items[0], signal)).skip, 'unavailable');
});

test('all eight formats pack actual files without path traversal', async () => {
  for (const format of Object.keys(formats)) {
    const result = await buildArchive({ items, title: '../test', format, signal,
      load: async item => ({ input: asInput(item) }) });
    assert.equal(result.blob.type, 'application/zip');
    assert.equal(result.counts.saved, 4);
    assert.doesNotMatch(result.name, /[/\\]/);
    assert.equal(new Set(result.rows.map(r => r.filename)).size, 4);
    const archive = Buffer.from(await result.blob.arrayBuffer());
    assert.equal(archive.readUInt16LE(archive.length - 12), 6);
    assert.ok(archive.includes('_videos.csv') && archive.includes('_export_report.txt'));
    assert.ok(archive.includes("'=1+2 / 例題"));
  }
});

test('partial failures preserve selected order and never leak raw errors into the report', async () => {
  const result = await buildArchive({ items, signal, title: 'Trial', format: 'md', load: async item => {
    if (item === items[0]) throw new Error('signed private request');
    if (item === items[1]) return { skip: 'noCaptions' };
    return { input: asInput(item) };
  } });
  assert.deepEqual(result.counts, { saved:2, failed:1, skipped:1, stopped:0 });
  assert.equal(result.rows[2].filename, '003_同名の動画.md');
  assert.ok(!(await result.blob.text()).includes('signed private request'));
});

test('stop and rate limit never fetch the remaining items', async () => {
  for (const reason of ['cancel','limited']) {
    const ctrl = new AbortController();
    const calls = [];
    const result = await buildArchive({ items, signal:ctrl.signal, title:'Trial', format:'json', load: async item => {
      calls.push(item.id);
      if (calls.length === 2) {
        if (reason === 'cancel') ctrl.abort();
        else throw new Error('limited');
      }
      return { input: asInput(item) };
    } });
    assert.deepEqual(calls, ids.slice(0,2));
    assert.equal(result.counts.saved, 1);
    assert.equal(result.counts.stopped, reason === 'cancel' ? 3 : 2);
  }
});
