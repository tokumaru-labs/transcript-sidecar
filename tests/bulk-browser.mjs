import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const extension = resolve(process.env.EXTENSION_ROOT || '.');
const out = process.env.TEST_ARTIFACTS || mkdtempSync(join(tmpdir(), 'bulk-check-'));
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, acceptDownloads: true, locale: 'ja-JP',
  viewport: { width:1100, height:820 },
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
});
context.setDefaultTimeout(8000);
const errors = [];
context.on('page', p => p.on('pageerror', err => errors.push(err.message)));

async function download(page, action, filename) {
  const [file] = await Promise.all([page.waitForEvent('download'), action.click()]);
  assert.ok(file.suggestedFilename().endsWith('.zip'));
  const dest = join(out, filename);
  await file.saveAs(dest);
  return readFileSync(dest);
}
const calls = [];
const ids = ['abcdef00001','abcdef00002','abcdef00003','abcdef00004','abcdef00005'];
const paths = ['videos','shorts','streams'];
const card = i => ({ richItemRenderer: { content: { lockupViewModel: {
  contentId: ids[i], contentType:'LOCKUP_CONTENT_TYPE_VIDEO',
  metadata: { lockupMetadataViewModel: { title: {content:'動画 ' + (i + 1)} } }
} } } });
const more = { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token:'second' } } } };
function render(data, player = {}) {
  return '<!doctype html><meta charset="utf-8"><script>var ytInitialData = ' + JSON.stringify(data)
    + '; var ytInitialPlayerResponse = ' + JSON.stringify(player) + ';var cfg={"INNERTUBE_CONTEXT":{"client":{"clientName":"WEB"}}};</script>';
}
await context.route(/^https?:/, async route => {
  const req = route.request();
  const url = new URL(req.url());
  const path = url.pathname;
  calls.push(path);
  if (url.hostname !== 'www.youtube.com') return route.abort();
  const html = body => route.fulfill({contentType:'text/html; charset=utf-8', body});
  if (path.startsWith('/@example/')) {
    const section = path.split('/').at(-1);
    const contents = {videos:[card(0),card(1),more], shorts:[card(3)], streams:[card(0),card(4)]};
    const tabs = paths.map(s => ({ tabRenderer:{ selected: s === section,
      endpoint:{ commandMetadata:{ webCommandMetadata:{ url:'/@example/' + s } } },
      content: { richGridRenderer: { contents: contents[s] } }
    } }));
    return html(render({ contents:{twoColumnBrowseResultsRenderer:{tabs}},
      metadata:{ channelMetadataRenderer:{title:'テストチャンネル'} } }));
  }
  if (path === '/youtubei/v1/browse') {
    return route.fulfill({json:{ onResponseReceivedActions: [{appendContinuationItemsAction: {
      continuationItems: [card(1),card(2)]
    }}]}});
  }
  if (path === '/watch') {
    const id = url.searchParams.get('v');
    const data = id === ids[1] ? {} : {updateEngagementPanelContentCommand:{
      contentSourcePanelIdentifier:{tag:'PAmodern_transcript_view'}, globalConfiguration:{params:'tmp-' + id}
    }};
    return html(render(data, { videoDetails:{videoId:id}, playabilityStatus:{status:'OK'} }));
  }
  if (path === '/youtubei/v1/get_panel') {
    const id = req.postDataJSON().params.substring(4);
    return route.fulfill({json:{content:{
      videoId:id === ids[2] ? 'not-this-id' : id, transcriptSegmentViewModel:{timestamp:'0:10',simpleText:'text of ' + id}
    }}});
  }
  return route.abort();
});

try {
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const base = 'chrome-extension://' + new URL(worker.url()).host;
  const demo = await context.newPage();
  await demo.goto(pathToFileURL(resolve('demo/一括保存を試す.html')).href);
  const button = (p, key) => p.locator('[data-action="' + key + '"]');
  const local = key => button(demo,key);
  const start = local('export');
  await demo.screenshot({ path:join(out, 'bulk-demo.png'), fullPage:true });
  const search = demo.locator('.bulk-search input');
  await search.fill('ミルク');
  assert.equal(await demo.locator('.bulk-row:visible').count(), 1);
  assert.equal(await demo.locator('.bulk-row :checked').count(), 8);
  assert.match(await demo.locator('.bulk-found').textContent(), /表示外も7本/);
  await local('match').click();
  assert.equal(await demo.locator('.bulk-row :checked').count(), 1);
  assert.equal(await demo.locator('.ts-track .selected').count(), 1);
  await demo.locator('#themeSelect').selectOption('dark');
  assert.equal(await search.inputValue(), 'ミルク');
  assert.equal(await demo.locator('.bulk-row :checked').count(), 1);
  await search.fill('no matching video');
  assert.equal(await local('match').isDisabled(), true);
  await search.press('Escape');
  assert.equal(await demo.locator('.bulk-row:visible').count(), 8);
  await local('none').click();
  assert.equal(await start.isDisabled(), true);
  await local('all').click();
  const zip = await download(demo, start, 'sample.zip');
  assert.equal(zip.readUInt16LE(zip.length - 12), 9);
  assert.equal(await demo.locator('.bulk-counts [data-status="skipped"]').innerText(), 'スキップ 1');
  assert.equal(await demo.locator('.ts-track .saved').count(), 7);
  assert.equal(await demo.locator('.ts-track .skipped').count(), 1);
  await demo.locator('#themeSelect').selectOption('editorial');
  assert.deepEqual(await download(demo, local('again'), 'sample-again.zip'), zip);
  await demo.locator('nav [aria-current="page"]').click();
  assert.equal(await local('again').isVisible(), true);
  const [other] = await Promise.all([demo.waitForEvent('popup'), demo.locator('nav a[href]').click()]);
  await other.locator('#captions').waitFor();
  await other.close();
  assert.equal(await local('again').isVisible(), true);
  await demo.screenshot({ path:join(out, 'bulk-done.png'), fullPage:true });
  await local('retry').click();
  assert.equal(await demo.locator('.bulk-row :checked').count(), 1);
  await local('all').click();
  await start.click();
  await local('stop').click();
  await local('again').waitFor();
  assert.ok(await demo.locator('.bulk-counts [data-status="stopped"]').isVisible());
  const file = {title:'テスト', url:'https://www.youtube.com/watch?v=' + ids[0],
    cues:[{startMs:1234,durationMs:500,text:'ファイルの中身'}]};
  await demo.locator('#files').setInputFiles([
    {name:'テスト.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))},
    {name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('bad')}
  ]);
  await demo.locator('.bulk-format select').selectOption('docx');
  const docZip = await download(demo, start, 'local-word.zip');
  assert.ok(docZip.includes('001_テスト.docx') && docZip.includes('ファイルの中身'));
  assert.equal(await demo.locator('.bulk-counts [data-status="failed"]').innerText(), '失敗 1');
  for (const width of [280, 375, 760, 1080]) {
    await demo.setViewportSize({ width, height:720 });
    assert.ok(await demo.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'width ' + width);
  }
  assert.deepEqual(calls, []);

  const yt = await context.newPage();
  await yt.goto('https://www.youtube.com/@example/videos');
  const driver = await context.newPage();
  await driver.goto(base + '/sidepanel.html');
  await yt.bringToFront();
  await driver.evaluate(async () => {
    const { openFloating } = await import('./src/floating-host.js');
    const [tab] = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
    await openFloating(tab);
  });
  const panel = yt.frames().find(f => f.url().startsWith(base + '/sidepanel.html#'));
  const action = key => button(panel,key);
  await panel.locator('.bulk-row').nth(1).waitFor();
  await action('channelAll').click();
  await panel.locator('.bulk-row').nth(4).waitFor();
  assert.equal(await panel.locator('.bulk-row').count(), 5);
  await yt.locator('[data-transcript-sidecar-floating]').screenshot({path:join(out,'channel.png')});
  assert.deepEqual(calls.filter(p => p === '/watch'), []);
  assert.equal(await action('load').isVisible(), false);
  await panel.locator('.bulk-number').fill('3');
  await action('take').click();
  assert.equal(await panel.locator('.bulk-row :checked').count(), 3);
  await panel.locator('#themeSelect').selectOption('dark');
  assert.equal(await panel.locator('.bulk-row :checked').count(), 3);
  await yt.locator('[data-transcript-sidecar-floating]').screenshot({path:join(out,'channel-dark.png')});
  const result = await download(yt, action('export'), 'selection.zip');
  assert.equal(result.readUInt16LE(result.length - 12), 3);
  assert.equal(calls.filter(p => p === '/watch').length, 3);
  assert.ok(!result.includes('tmp-') && !result.includes(ids[3]) && !result.includes(ids[4]));
  assert.ok(result.includes('text of ' + ids[0]) && !result.includes('text of ' + ids[2]));
  for (const key of ['saved','skipped','failed']) {
    assert.match(await panel.locator('.bulk-counts [data-status="' + key + '"]').innerText(), / 1$/);
  }
  await panel.locator('#langEnButton').click();
  assert.equal(await action('retry').innerText(), 'Select missing');
  assert.equal(await panel.locator('.bulk-search input').getAttribute('aria-label'), 'Search titles');
  await action('retry').click();
  assert.equal(await panel.locator('.bulk-row :checked').count(), 2);
  await yt.setViewportSize({ width:300,height:700 });
  assert.ok(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('PASS demo select, ZIP, stop, retry, import, adaptive UI; extension with local YouTube fixtures, channel tabs, paging, ID mismatch, EN, no unselected requests.');
} finally { await context.close(); }
