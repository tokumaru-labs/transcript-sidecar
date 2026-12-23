import { buildArchive, cleanName, fileName, formats, pause } from './bulk-archive.js';
import { bulkText as t } from './bulk-labels.js';
import { openCollection, continueCollection, loadPublicTranscript } from './bulk-youtube.js';
import { downloadBlob } from './files.js';
import { drawTrack } from './timeline.js';

function tag(type, cls, text) {
  const node = document.createElement(type);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createBulkView(root, { localLoad, busyChanged = () => {} } = {}) {
  const local = Boolean(localLoad);
  const labels = [];
  const controls = [];
  const label = (node, key) => {
    labels.push([node, key]);
    node.textContent = t(key);
    return node;
  };
  function button(key, action, cls = '') {
    const btn = tag('button', 'bulk-btn ' + cls);
    btn.type = 'button';
    btn.dataset.action = key;
    btn.addEventListener('click', action);
    if (key !== 'stop') controls.push(btn);
    return label(btn, key);
  }
  const picker = tag('section', 'bulk-picker');
  const header = tag('header', 'ts-deck bulk-header');
  const category = tag('span', 'deck-label');
  const title = tag('h2', 'bulk-title');
  const counter = tag('span', 'bulk-count');
  const sources = tag('div', 'bulk-sources');
  const rail = tag('div', 'ts-track');
  rail.setAttribute('aria-hidden', 'true');
  const cap = tag('div', 'deck-cap');
  cap.append(category, sources);
  header.append(cap, title, counter, rail);
  const toolbar = tag('div', 'bulk-toolbar');
  const searchBox = tag('div', 'bulk-search');
  const search = tag('input');
  search.type = 'search';
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.addEventListener('input', () => { if (!controller) refresh(); });
  searchBox.append(search);
  controls.push(search);
  const found = tag('div', 'bulk-found');
  const matches = tag('span');
  matches.setAttribute('role', 'status');
  const match = button('match', () => {
    const visible = items.filter(item => !entries.get(item.id).row.hidden);
    if (visible.length) choose(visible);
  });
  found.append(matches, match);
  const amount = tag('input', 'bulk-number');
  amount.type = 'number';
  amount.min = '1';
  amount.value = '10';
  const first = tag('label', 'bulk-first');
  first.append(label(tag('span'), 'first'), amount);
  const take = () => {
    const n = Math.min(items.length, Math.max(1, Math.floor(amount.valueAsNumber || 1)));
    amount.value = String(n);
    choose(items.slice(0, n));
  };
  amount.addEventListener('keydown', e => { if (e.key === 'Enter') take(); });
  toolbar.append(searchBox, button('all', () => choose(items)), button('none', () => choose([])), first, button('take', take));
  const list = tag('div', 'bulk-list');
  list.setAttribute('role','group');
  const paging = tag('div', 'bulk-paging');
  const listingProgress = tag('div', 'bulk-list-progress');
  const more = button('load', () => readMore('next'));
  const allPages = button('toEnd', () => readMore('end'));
  const fullChannel = button('channelAll', () => readMore('channel'));
  paging.append(more, allPages, fullChannel);
  const pageNote = tag('p', 'bulk-notice');
  picker.append(header, toolbar, found, list, paging, pageNote, listingProgress);

  const output = tag('section', 'bulk-output');
  const manifest = tag('details', 'bulk-manifest');
  const heading = label(tag('summary'), 'setup');
  const zip = tag('div', 'bulk-zip');
  const config = tag('label', 'bulk-format');
  const format = tag('select');
  for (const [key, name] of Object.entries(formats)) format.add(new Option(name, key));
  format.addEventListener('change', invalidate);
  config.append(label(tag('span'), 'format'), format);
  const summary = tag('div', 'bulk-counts');
  const preview = tag('div', 'bulk-files');
  manifest.append(heading, zip, preview);
  const note = label(tag('p', 'bulk-note'), local ? 'details' : 'public');
  const timing = label(tag('p', 'bulk-timing'), 'timing');
  const start = button('export', run, 'bulk-primary');
  const resultBar = tag('div', 'bulk-retry');
  const save = button('again', () => { if (result) downloadBlob(result.name, result.blob); });
  const retry = button('retry', () => {
    if (!result) return;
    search.value = '';
    choose(result.rows.filter(row => row.status !== 'saved').map(row => row.item));
  });
  resultBar.append(save, retry);
  const feedback = tag('div', 'bulk-feedback');
  const status = tag('div', 'bulk-message');
  status.setAttribute('role', 'status');
  const meter = tag('progress');
  const stop = button('stop', () => {
    controller?.abort();
    stop.disabled = true;
    stop.textContent = t('stopping');
  });
  feedback.append(status, meter, stop);
  const bar = tag('div', 'bulk-actions');
  const meta = tag('div', 'bulk-meta');
  bar.append(config, start, resultBar);
  meta.append(note, manifest);
  output.append(feedback, summary, bar, meta, timing);
  root.classList.add('bulk-view');
  root.replaceChildren(picker, output);

  let items = [];
  let selected = new Set();
  let feed = null;
  let originTitle = '';
  let kind = '';
  let result = null;
  let controller = null;
  let pageIssue = '';
  let loadedTabs = new Set();
  let pendingTabs = [];
  let progressRows = null;
  let currentId = null;
  const entries = new Map();

  function lock(active) {
    controller = active ? new AbortController() : null;
    for (const control of [...controls, format, amount]) control.disabled = active;
    for (const entry of entries.values()) entry.checkbox.disabled = active;
    stop.hidden = !active;
    stop.disabled = false;
    stop.textContent = t('stop');
    meter.hidden = !active;
    if (active) meter.removeAttribute('value');
    else {
      output.prepend(feedback);
      progressRows = currentId = null;
    }
    busyChanged(active);
    if (!active) refresh();
    return controller?.signal;
  }

  function choose(rows) {
    if (controller) return;
    selected = new Set(rows.map(v => v.id));
    for (const [id, entry] of entries) entry.checkbox.checked = selected.has(id);
    invalidate();
  }

  function invalidate() {
    if (controller) return;
    if (result) {
      result = null;
      for (const { detail } of entries.values()) detail.textContent = '';
    }
    status.textContent = '';
    refresh();
  }

  function append(rows) {
    const autoSelect = items.length === selected.size;
    const fragment = document.createDocumentFragment();
    for (const item of rows) {
      if (entries.has(item.id)) continue;
      items.push(item);
      if (autoSelect) selected.add(item.id);
      const row = tag('label', 'bulk-row');
      const checkbox = tag('input');
      checkbox.type = 'checkbox';
      checkbox.checked = autoSelect;
      checkbox.disabled = Boolean(controller);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selected.add(item.id);
        else selected.delete(item.id);
        invalidate();
      });
      const index = tag('span', 'bulk-index', String(items.length).padStart(2, '0'));
      const text = tag('span', 'bulk-name', item.title);
      text.title = item.title;
      const detail = tag('span', 'bulk-detail');
      row.append(checkbox, index, text, detail);
      entries.set(item.id, { row, checkbox, detail, key: item.title.normalize('NFKC').toLowerCase() });
      fragment.append(row);
    }
    list.append(fragment);
    refresh();
  }

  function updateRows(rows) {
    for (const row of rows) {
      const detail = entries.get(row.item.id)?.detail;
      if (!detail) continue;
      detail.dataset.status = row.status;
      detail.textContent = t(row.reason || row.status);
    }
  }

  // Filtering is local and independent of selection. The explicit match action
  // replaces the set; normal all/none/first actions continue to cover the whole list.
  function filterRows() {
    search.placeholder = t('search');
    search.setAttribute('aria-label', t('search'));
    const query = search.value.normalize('NFKC').trim().toLowerCase();
    let count = 0;
    let outside = 0;
    for (const [id, entry] of entries) {
      entry.row.hidden = !entry.key.includes(query);
      if (!entry.row.hidden) count++;
      else if (selected.has(id)) outside++;
    }
    found.hidden = !query;
    match.disabled = Boolean(controller) || !count;
    matches.textContent = t('matches', { n: count }) + (outside ? ' · ' + t('outside', { n: outside }) : '');
  }

  function renderRail() {
    const states = new Map((result?.rows || progressRows || []).map(row => [row.item.id, row.status]));
    if (currentId) states.set(currentId, 'current');
    drawTrack(rail, items.length, (from, until) => {
      let active = 0;
      let ok = 0;
      let other = '';
      for (let i = from; i < until; i++) {
        const id = items[i].id;
        if (!selected.has(id)) continue;
        active++;
        const status = states.get(id);
        if (status === 'current') return 'current';
        if (status === 'saved') ok++;
        else if (status) other = status;
      }
      return other || (active && active === ok ? 'saved' : active === until - from ? 'selected' : active ? 'some' : '');
    });
  }

  function refresh() {
    const n = selected.size;
    const shown = items.filter(item => selected.has(item.id));
    const zipTitle = originTitle || 'Transcript Sidecar';
    title.textContent = zipTitle;
    category.textContent = t(kind);
    counter.textContent = t('selected', { n, total: items.length });
    sources.textContent = [...loadedTabs].map(tab => t(tab)).join('  /  ');
    sources.hidden = !loadedTabs.size;
    filterRows();
    renderRail();
    toolbar.hidden = !items.length;
    list.hidden = !items.length;
    more.hidden = allPages.hidden = !feed?.token;
    fullChannel.hidden = !pendingTabs.length;
    paging.hidden = !feed?.token && !pendingTabs.length;
    pageNote.textContent = [pageIssue ? t(pageIssue)
      : !local && feed ? t(feed.token ? 'notDone' : 'loaded') : '', feed?.notice].filter(Boolean).join(' · ');
    pageNote.hidden = !pageNote.textContent;
    pageNote.classList.toggle('bulk-warning', Boolean(pageIssue));
    amount.max = String(items.length);
    amount.setAttribute('aria-label', t('firstCount'));
    list.setAttribute('aria-label', t('select'));
    zip.textContent = cleanName(zipTitle) + '_transcripts.zip';
    start.textContent = t('export', { n });
    start.disabled = Boolean(controller) || !n;
    start.hidden = Boolean(result || controller);
    resultBar.hidden = !result;
    summary.hidden = !result;
    timing.hidden = !['srt','vtt'].includes(format.value);
    preview.replaceChildren();
    const files = result ? result.rows.filter(row => row.filename).map(row => row.filename)
      : shown.slice(0, 6).map((item, i) => fileName(item, i, format.value));
    for (const name of files.slice(0, 6)) {
      const line = tag('span', 'bulk-file', name);
      line.title = name;
      preview.append(line);
    }
    const extra = (result ? files.length : n) - 6;
    if (extra > 0) preview.append(tag('span', 'bulk-overflow', t('more', { n: extra })));
    for (const name of ['_videos.csv', '_export_report.txt']) preview.append(tag('span', 'bulk-file bulk-report', name));
    if (result) {
      summary.replaceChildren();
      for (const [state, count] of Object.entries(result.counts)) {
        if (state === 'stopped' && !count) continue;
        const value = tag('span', '', t(state) + ' ' + count);
        value.dataset.status = state;
        if (count === 0) value.className = 'zero';
        summary.append(value);
      }
      retry.hidden = result.counts.saved === result.rows.length;
      save.textContent = t(result.counts.stopped ? 'partial' : 'again');
      status.textContent = t(result.counts.stopped ? 'incomplete' : 'complete');
      updateRows(result.rows);
    }
  }

  function reset() {
    controller?.abort();
    items = [];
    selected.clear();
    entries.clear();
    list.replaceChildren();
    loadedTabs.clear();
    pendingTabs = [];
    search.value = '';
    manifest.open = false;
    pageIssue = kind = originTitle = status.textContent = '';
    feed = result = null;
    root.hidden = true;
    lock(false);
  }

  async function open(target) {
    reset();
    root.hidden = false;
    kind = target.kind;
    listingProgress.append(feedback);
    const signal = lock(true);
    refresh();
    status.textContent = t('loading', { n: 0 });
    try {
      const first = await openCollection(target, signal);
      signal.throwIfAborted();
      feed = first;
      originTitle = String(feed.title);
      if (target.section) loadedTabs.add(target.section);
      pendingTabs = feed.available.filter(s => !loadedTabs.has(s));
      append(feed.items);
      if (!items.length && !feed.token) pageIssue = 'noItems';
    } catch (e) {
      if (signal === controller?.signal) pageIssue = e.message === 'limited' ? 'limited' : 'noItems';
    } finally {
      if (signal === controller?.signal) { status.textContent = ''; lock(false); }
    }
  }

  async function readMore(mode) {
    if (!feed || controller) return;
    invalidate();
    listingProgress.append(feedback);
    const signal = lock(true);
    start.hidden = true;
    feedback.scrollIntoView({ block: 'nearest' });
    pageIssue = '';
    let pageCount = 0;
    try {
      while (feed.token || (mode === 'channel' && pendingTabs.length)) {
        status.textContent = t('loading', { n: items.length });
        if (pageCount++) await pause(800, signal);
        if (feed.token) {
          const rows = await continueCollection(feed, signal);
          signal.throwIfAborted();
          const previous = items.length;
          append(rows);
          if (items.length === previous && feed.token) throw new Error('formatError');
        } else {
          const section = pendingTabs[0];
          const next = await openCollection({ ...feed.target, section }, signal);
          signal.throwIfAborted();
          feed = next;
          loadedTabs.add(section);
          pendingTabs.shift();
          append(feed.items);
        }
        if (mode === 'next') break;
      }
    } catch (e) {
      if (!signal.aborted) pageIssue = e.message === 'limited' ? 'limited' : 'failedPage';
    } finally {
      if (signal === controller?.signal) { status.textContent = ''; lock(false); }
    }
  }

  async function run() {
    if (controller || !selected.size) return;
    const chosen = items.filter(item => selected.has(item.id));
    const signal = lock(true);
    start.hidden = true;
    const job = {
      items: chosen, title: originTitle, format: format.value, label: t,
      load: localLoad || ((item, signal) => loadPublicTranscript(item, signal, feed.target.tabId)),
      delay: local ? 0 : 1000, signal,
      onProgress(index, item, rows) {
        if (signal.aborted) return;
        if (rows.length) updateRows([rows.at(-1)]);
        progressRows = rows;
        currentId = item.id;
        const detail = entries.get(item.id).detail;
        detail.dataset.status = 'current';
        detail.textContent = t('inProgress');
        renderRail();
        status.textContent = t(local ? 'packing' : 'running', { i: index + 1, n: chosen.length });
        meter.max = chosen.length;
        meter.value = index;
        if (index === 0) feedback.scrollIntoView({ block: 'nearest' });
      }
    };
    try {
      const completed = await buildArchive(job);
      if (signal !== controller?.signal) return;
      result = completed;
      if (!signal.aborted && !result.counts.stopped) downloadBlob(result.name, result.blob);
    } catch {
      if (signal === controller?.signal) status.textContent = t('packingFailed');
    } finally {
      if (signal === controller?.signal) lock(false);
    }
  }

  return {
    open, reset,
    get busy() { return Boolean(controller); },
    setLocal(title, rows, type = 'sample') {
      reset();
      originTitle = title;
      kind = type;
      root.hidden = false;
      append(rows);
    },
    translate() {
      for (const [el, key] of labels) el.textContent = t(key);
      refresh();
    }
  };
}
