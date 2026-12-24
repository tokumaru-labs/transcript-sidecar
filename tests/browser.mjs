import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const out = process.env.TEST_ARTIFACTS || mkdtempSync(join(tmpdir(), 'sidecar-check-'));
const extension = resolve(process.env.EXTENSION_ROOT || '.');
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, acceptDownloads: true, locale: 'ja-JP',
  viewport: { width: 1070, height: 820 },
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
});
ctx.setDefaultTimeout(7000);
const errors = [];
const requests = [];
ctx.on('page', p => p.on('pageerror', err => errors.push(err.message)));
const id = 'tSide_12345';
const metadata = {
  videoDetails: { videoId: id, title: '朝の一杯 ｜ ハンドドリップの基本' },
  captions: { playerCaptionsTracklistRenderer: { captionTracks: [{
    baseUrl: 'https://www.youtube.com/api/timedtext?v=' + id + '&sig=private',
    name: { simpleText: '日本語' }, languageCode: 'ja', vssId: '.ja'
  }] } }
};
const events = [
  [0, 3220, '一杯分のコーヒーを淹れます。'], [4100, 1200, 'ペーパーの継ぎ目を折ります。'],
  [6550, 1780, '表面を平らにならします。'], [9100, 0, '中心から、少しずつお湯を注ぎます。'],
  [13500, 2300, 'Café & 紅茶 <A>'], [3601009, 0, '=1+2, "珈琲"']
].map(([tStartMs, dDurationMs, utf8]) => ({ tStartMs, dDurationMs, segs: [{ utf8 }] }));
await ctx.route(/^https?:/, route => {
  const url = new URL(route.request().url());
  requests.push(url.pathname);
  if (url.hostname === 'www.youtube.com' && url.pathname === '/watch') {
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>Fixture</title><script>window.ytInitialPlayerResponse='
      + JSON.stringify(metadata) + '</script><div id="movie_player"></div>' });
  }
  if (url.hostname === 'www.youtube.com' && url.pathname === '/api/timedtext') {
    return route.fulfill({ json: { events }, headers: { 'Access-Control-Allow-Origin': '*' } });
  }
  if (url.hostname === 'www.youtube.com' && url.pathname === '/playlist' && url.searchParams.get('list') === 'private') {
    const contents = [id, 'tSide_67890'].map(videoId => ({ playlistVideoRenderer: { videoId } }));
    const tabRenderer = { selected: true, content: { sectionListRenderer: { contents } } };
    const data = { contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer }] } } };
    return route.fulfill({ contentType: 'text/html', body: '<script>var ytInitialData = ' + JSON.stringify(data) + ';</script>' });
  }
  return route.abort();
});
async function download(page, button, target) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const path = join(out, target || file.suggestedFilename());
  await file.saveAs(path);
  return { path, filename: file.suggestedFilename(), data: readFileSync(path) };
}
async function verifyPrint(button, name) {
  const [sheet] = await Promise.all([ctx.waitForEvent('page'), button.click()]);
  await sheet.locator('article p').first().waitFor();
  assert.match(await sheet.locator('article').innerText(), /コーヒー|印刷テスト/);
  assert.equal(await sheet.locator('#movie_player, [data-format], iframe').count(), 0);
  await sheet.emulateMedia({ media: 'print' });
  assert.equal(await sheet.locator('nav').isVisible(), false);
  const pdf = await sheet.pdf({ path: join(out, name + '.pdf'), preferCSSPageSize: true });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  await sheet.close();
}

try {
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const base = 'chrome-extension://' + new URL(worker.url()).host;
  const yt = await ctx.newPage();
  yt.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 200)); });
  await yt.goto('https://www.youtube.com/watch?v=' + id + '&list=private');
  const driver = await ctx.newPage();
  await driver.goto(base + '/sidepanel.html');
  await yt.bringToFront();
  await driver.evaluate(async () => {
    const { openFloating } = await import('./src/floating-host.js');
    const [tab] = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
    await openFloating(tab);
  });
  const panel = yt.frames().find(f => f.url().startsWith(base + '/sidepanel.html#'));
  assert.ok(panel, 'floating extension frame');
  await panel.locator('.cue').first().waitFor();
  assert.equal(await panel.locator('.cue').count(), events.length);
  const box = yt.locator('[data-transcript-sidecar-floating]');
  const open = panel.locator('#exportButton');
  const menu = panel.locator('#exportDialog');
  await panel.locator('#langJaButton').click();
  const panelPicker = panel.getByRole('combobox', { name:'配色' });
  assert.equal(await panelPicker.inputValue(), 'system');
  await yt.emulateMedia({ colorScheme:'dark' });
  await panel.locator('html[data-theme="dark"]').waitFor();
  await panelPicker.selectOption('editorial');
  assert.equal(await panel.locator('html').evaluate(el => getComputedStyle(el).colorScheme), 'light');
  await yt.emulateMedia({ colorScheme:'light' });
  await yt.emulateMedia({ colorScheme:'dark' });
  assert.equal(await panel.locator('html').getAttribute('data-theme'), 'editorial');
  await yt.emulateMedia({ colorScheme:'light' });
  await box.screenshot({ path: join(out, 'panel.png') });
  await open.click();
  assert.equal(await menu.locator('[data-format]').count(), 9);
  assert.equal(await menu.locator('.format-set').count(), 4);
  await box.screenshot({ path: join(out, 'menu.png') });
  const slider = menu.locator('#cueTape input');
  await slider.press('ArrowRight');
  assert.equal(await menu.locator('#cueTape time').textContent(), '00:04');
  assert.match(await menu.locator('#cueTape .ts-line').textContent(), /ペーパー/);
  await slider.press('Home');
  assert.equal(await menu.locator('#cueTape .current').count(), 1);
  console.log('Floating extension rendered', requests);
  const button = format => menu.locator('[data-format="' + format + '"]');
  assert.equal(await menu.locator('#exportTitle').innerText(), metadata.videoDetails.title);
  await verifyPrint(button('pdf'), 'extension');
  await yt.bringToFront();
  await panel.locator('#cueSearch').fill('ペーパー');
  await panelPicker.selectOption('dark');
  assert.equal(await panel.locator('#cueSearch').inputValue(), 'ペーパー');
  assert.equal(await panel.locator('html').evaluate(el => getComputedStyle(el).colorScheme), 'dark');
  assert.equal(await driver.evaluate(() => localStorage.getItem('transcriptSidecar.theme')), 'dark');
  assert.ok(await panel.locator('.cue:visible').count() < events.length);
  for (const [format, suffix] of Object.entries({
    txt: '.txt', md: '.timed.md', obsidian: '.obsidian.md', docx: '.docx',
    csv: '.csv', srt: '.srt', vtt: '.vtt', json: '.json'
  })) {
    await open.click();
    assert.equal(await menu.locator('#exportCount').innerText(), '字幕全6件');
    await slider.press('End');
    assert.equal(await menu.locator('#cueTape time').textContent(), '1:00:01');
    const { filename, data } = await download(yt, button(format), 'ext' + suffix);
    assert.ok(filename.endsWith(suffix), filename);
    assert.ok(!data.includes('private'));
    assert.ok(data.includes('珈琲'), format);
    assert.ok(data.includes('一杯分のコーヒー'), 'previewing a different cue must not crop ' + format);
    assert.equal(await menu.isVisible(), false);
    console.log(format, filename, data.length);
  }
  const quickMd = await download(yt, panel.locator('#downloadMarkdownButton'), 'quick.md');
  assert.match(quickMd.data.toString(), /## Transcript/);
  assert.doesNotMatch(quickMd.data.toString(), /\*\*00:04/);
  const quickText = await download(yt, panel.locator('#downloadTxtButton'), 'quick.txt');
  assert.deepEqual(quickText.data, readFileSync(join(out, 'ext.txt')));
  await panel.locator('#langEnButton').click();
  const englishThemePicker = panel.getByRole('combobox', { name:'Theme' });
  assert.equal(await englishThemePicker.inputValue(), 'dark');
  await englishThemePicker.selectOption('system');
  await panel.locator('html[data-theme="editorial"]').waitFor();
  await yt.emulateMedia({ colorScheme: 'dark' });
  await panel.locator('html[data-theme="dark"]').waitFor();
  await open.click();
  assert.equal(await panel.locator('#exportHeading').innerText(), 'Choose a format');
  for (const width of [320, 280, 374]) {
    await yt.setViewportSize({ width, height: 750 });
    const bounds = await menu.evaluate(el => [el.scrollWidth, el.clientWidth, el.getBoundingClientRect().right]);
    assert.ok(bounds[0] <= bounds[1] && bounds[2] <= width, JSON.stringify(bounds));
    await box.screenshot({ path: join(out, 'dark-' + width + '.png') });
  }
  await yt.keyboard.press('Escape');
  await menu.waitFor({state: 'hidden'});
  assert.equal(await panel.evaluate(() => document.activeElement.id), 'exportButton');
  await open.click();
  await panel.locator('#exportClose').click();
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await panel.locator('#cueSearch').inputValue(), 'ペーパー');
  assert.equal(requests.filter(p => p === '/api/timedtext').length, 1);

  const vtt = readFileSync(join(out, 'ext.vtt'), 'utf8');
  const nativeCues = await driver.evaluate(async data => {
    const video = document.createElement('video');
    const track = document.createElement('track');
    video.append(track);
    document.body.append(video);
    track.track.mode = 'hidden';
    return new Promise((success, fail) => {
      track.onload = () => success(Array.from(track.track.cues, c => [c.startTime, c.endTime, c.getCueAsHTML().textContent]));
      track.onerror = () => fail(new Error('Failed to parse VTT'));
      track.src = URL.createObjectURL(new Blob([data], { type: 'text/vtt' }));
    });
  }, vtt);
  assert.equal(nativeCues.length, 6);
  assert.deepEqual(nativeCues[4], [13.5, 15.8, 'Café & 紅茶 <A>']);
  assert.deepEqual(nativeCues[5].slice(0, 2), [3601.009, 3604.009]);

  // A watch page with a list should offer an obvious, full-width action in both languages.
  const playlist = panel.locator('#bulkSwitch');
  for (const [lang, label] of [['En', 'Export this playlist'], ['Ja', '再生リストをまとめて保存']]) {
    await panel.locator('#lang' + lang + 'Button').click();
    await panel.getByRole('button', { name: label, exact: true }).waitFor();
    for (const theme of ['dark', 'editorial']) {
      await panel.locator('#themeSelect').selectOption(theme);
      for (const width of [280, 350, 374]) {
        await yt.setViewportSize({ width, height: 820 });
        const rect = await playlist.boundingBox();
        const card = await panel.locator('.video-card').boundingBox();
        assert.ok(rect.height >= 40 && rect.width >= card.width - 1 && rect.y + rect.height <= card.y, JSON.stringify(rect));
        assert.ok(await playlist.evaluate(el => el.scrollWidth <= el.clientWidth &&
          el.getBoundingClientRect().right <= innerWidth && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'));
      }
    }
  }
  const zipLabel = playlist.getByText('ZIP', { exact: true });
  assert.equal(await zipLabel.isVisible(), true);
  assert.deepEqual(requests, ['/watch', '/api/timedtext']);
  await playlist.press('Enter');
  await panel.locator('.bulk-row').nth(1).waitFor();
  assert.equal(await playlist.getAttribute('aria-expanded'), 'true');
  assert.equal(await zipLabel.isVisible(), false);
  assert.equal(await panel.locator('#content').isVisible(), false);
  await panel.getByRole('button', { name: '動画の字幕に戻る' }).click();
  await panel.locator('.cue').first().waitFor();
  assert.equal(await playlist.getAttribute('aria-expanded'), 'false');
  assert.equal(await panel.locator('#bulkPanel').isVisible(), false);
  // Simulate navigating to a single video without a playlist, then refresh the panel.
  await yt.evaluate(videoId => history.replaceState(null, '', '/watch?v=' + videoId), id);
  await panel.locator('#refreshButton').click();
  await panel.locator('#videoUrl:not([href*="list="])').waitFor();
  await panel.locator('.cue').first().waitFor();
  assert.equal(await playlist.isVisible(), false);

  const demo = await ctx.newPage();
  await demo.goto(pathToFileURL(resolve('demo/書き出しを試す.html')).href);
  await demo.setViewportSize({ width: 1080, height: 700 });
  const theme = demo.locator('#themeSelect');
  const background = () => demo.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
  assert.deepEqual(await theme.locator('option').allTextContents(), ['自動','Dark','Editorial']);
  await demo.emulateMedia({ colorScheme:'light' });
  await demo.locator('html[data-theme="editorial"]').waitFor();
  const paper = await background();
  await demo.emulateMedia({ colorScheme:'dark' });
  await demo.locator('html[data-theme="dark"]').waitFor();
  const navy = await background();
  assert.notEqual(paper, navy);
  await theme.selectOption('editorial');
  await demo.reload();
  assert.equal(await theme.inputValue(), 'editorial');
  assert.equal(await background(), paper);
  const scrub = demo.locator('#cueTape .ts-scrub');
  const thumb = scrub.locator('input');
  await thumb.press('ArrowRight');
  await thumb.press('ArrowRight');
  await thumb.blur();
  // Inspect the rendered thumb because getComputedStyle cannot measure this pseudo-element.
  async function checkPlayhead(editorial) {
    const raster = await scrub.screenshot();
    const marker = await demo.evaluate(async ({ pixels, editorial }) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(pixels)], { type:'image/png' }));
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const row = y => {
        const data = ctx.getImageData(0, y, bitmap.width, 1).data;
        const ink = [];
        for (let i = 0; i < data.length; i += 4) {
          const [r,g,b] = data.subarray(i, i + 3);
          if (editorial ? Math.max(r,g,b) < 45 : g > 165 && b > 165 && g - r > 80) ink.push(i / 4);
        }
        return { ink, data };
      };
      const { ink, data } = row(Math.floor(bitmap.height / 2));
      // The first edge pixel can be antialiased on a fractional slider position.
      const outline = x => editorial
        ? data[4*x] > 225 && data[4*x+1] > 225 && data[4*x+2] > 225
        : data[4*x] < 75 && data[4*x+1] < 100 && data[4*x+2] < 115;
      return {
        head: row(2).ink.length, stem: ink.length,
        center: (ink[0] + ink.at(-1) + 1) / 2,
        separated: (outline(ink[0]-1) || outline(ink[0]-2)) &&
          (outline(ink.at(-1)+1) || outline(ink.at(-1)+2))
      };
    }, { pixels: [...raster], editorial });
    assert.ok(marker.stem >= (editorial ? 5 : 2) && marker.head >= marker.stem + 4 && marker.separated,
      JSON.stringify({ editorial, ...marker }));
    const bounds = await scrub.evaluate(el => {
      const cue = el.querySelector('.current').getBoundingClientRect();
      const left = el.getBoundingClientRect().left;
      return [cue.left - left, cue.right - left];
    });
    assert.ok(marker.center >= bounds[0] - 1 && marker.center <= bounds[1] + 1,
      JSON.stringify({ center:marker.center, cue:bounds }));
  }
  await checkPlayhead(true);
  assert.equal(await demo.locator('#cueTape time').innerText(), '00:07');
  await demo.screenshot({ path: join(out, 'preview.png'), fullPage:true });
  await theme.selectOption('dark');
  await demo.emulateMedia({ colorScheme:'light' });
  assert.equal(await background(), navy);
  await checkPlayhead(false);
  await demo.screenshot({ path: join(out, 'preview-dark.png'), fullPage:true });
  const action = name => demo.locator('[data-format="' + name + '"]');
  await verifyPrint(action('pdf'), 'sample');
  await demo.bringToFront();
  for (const fmt of ['txt', 'md', 'obsidian', 'docx', 'csv', 'srt', 'vtt', 'json']) {
    const file = await download(demo, action(fmt));
    assert.ok(file.data.includes('コーヒー'));
  }
  await demo.locator('#source').fill('https://other.invalid/watch?v=' + id);
  assert.ok(await action('txt').isDisabled());
  await demo.locator('#source').fill('https://youtu.be/' + id + '?si=private');
  await demo.locator('#captions').fill('missing timestamp');
  assert.ok(await action('obsidian').isDisabled());
  assert.equal(await demo.locator('#title').inputValue(), '');
  assert.equal(await demo.locator('#cueTape').isVisible(), false);
  await demo.locator('#captions').fill('[00:05] 印刷テスト\n[1:02:03] 後半の見直し');
  await demo.locator('#title').fill('講義 / ノート <tags> & #2');
  await demo.locator('nav [aria-current="page"]').click();
  assert.equal(await demo.locator('#title').inputValue(), '講義 / ノート <tags> & #2');
  assert.equal(await demo.locator('#captions').inputValue(), '[00:05] 印刷テスト\n[1:02:03] 後半の見直し');
  const [other] = await Promise.all([demo.waitForEvent('popup'), demo.locator('nav a[href]').click()]);
  await other.locator('.bulk-row').first().waitFor();
  assert.equal(await other.locator('#themeSelect').inputValue(), 'dark');
  await other.locator('#themeSelect').selectOption('editorial');
  await demo.locator('html[data-theme="editorial"]').waitFor();
  assert.equal(await theme.inputValue(), 'editorial');
  assert.equal(await demo.locator('#captions').inputValue(), '[00:05] 印刷テスト\n[1:02:03] 後半の見直し');
  await other.close();
  assert.equal(await demo.locator('#title').inputValue(), '講義 / ノート <tags> & #2');
  assert.equal(await demo.locator('#exportCount').innerText(), '字幕全2件');
  await demo.locator('#cueTape input').press('End');
  assert.equal(await demo.locator('#cueTape .ts-line').innerText(), '後半の見直し');
  const obs = await download(demo, action('obsidian'), 'pasted.md');
  assert.ok(obs.data.includes('https://www.youtube.com/watch?v=' + id + '&t=3723s'));
  assert.ok(!obs.data.includes('private'));
  const custom = await download(demo, action('json'), 'pasted.json');
  assert.equal(JSON.parse(custom.data).cues[1].startMs, 3723000);
  await demo.locator('#example').click();
  assert.equal(await demo.locator('#exportCount').innerText(), '字幕全6件');
  assert.equal(await demo.locator('#cueTape time').innerText(), '00:00');
  for (const width of [280, 300, 320, 340, 360, 374, 480, 761, 850, 920]) {
    await demo.setViewportSize({ width, height: 710 });
    assert.ok(await demo.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'preview ' + width);
    const overflow = await demo.locator('.format-set b').evaluateAll(nodes =>
      nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
    assert.deepEqual(overflow, [], 'format names at width ' + width);
  }
  await demo.setViewportSize({ width:320, height:710 });
  await demo.locator('#captions').fill(Array.from({ length:180 }, (_, i) => '[00:01] 字幕 ' + (i + 1)).join('\n'));
  for (const [key, index] of [['End', 180], ['Home', 1]]) {
    await thumb.press(key);
    await thumb.blur();
    assert.equal(await demo.locator('#cueTape .ts-line').innerText(), '字幕 ' + index);
    await checkPlayhead(true);
  }
  await demo.evaluate(() => localStorage.setItem('transcriptSidecar.theme', 'unknown'));
  await demo.reload();
  assert.equal(await theme.inputValue(), 'system');
  assert.equal(await background(), paper);
  await demo.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Blocked', 'SecurityError'); }
  }));
  await demo.reload();
  await theme.selectOption('dark');
  assert.equal(await background(), navy);
  assert.ok(await action('txt').isEnabled());
  assert.deepEqual(requests, ['/watch', '/api/timedtext', '/playlist', '/api/timedtext', '/api/timedtext']);
  console.log('Local demo, playlist action, quick actions, localized layout, native VTT and print checks passed.');
} finally {
  await ctx.close();
}
console.log({ out, errors, requests });
assert.deepEqual(errors, []);
