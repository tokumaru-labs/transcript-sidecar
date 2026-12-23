import { saveFormat } from '../src/export-dialog.js';
import { setLanguage, translate } from '../src/i18n.js';
import { renderCuePreview } from '../src/timeline.js';
import { bindTheme } from '../src/theme.js';

bindTheme();
setLanguage('ja');
const el = id => document.getElementById(id);
const buttons = document.querySelectorAll('[data-format]');
const state = { tracks: [], selectedTrackIndex: 0 };
let toast;
let demo = true;
const sampleTitle = '朝の一杯 ｜ ハンドドリップの基本';

function videoId(value) {
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^www\./, '');
  const id = host === 'youtu.be' ? url.pathname.slice(1)
    : ['youtube.com', 'm.youtube.com'].includes(host)
      ? url.pathname === '/watch' ? url.searchParams.get('v')
        : url.pathname.match(/^\/(?:shorts|live)\/([\w-]+)/)?.[1]
      : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

function update() {
  const cues = [];
  let error = '';
  state.videoTitle = el('title').value.trim() || 'YouTube Transcript';
  state.videoIdentity = videoId(el('source').value.trim());
  if (state.videoIdentity === null) error = '動画の URL を確認するか、空欄にしてください。';
  for (const [index, line] of el('captions').value.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const match = line.trim().match(/^\[(?:(\d{1,3}):)?([0-5]?\d):([0-5]\d)\]\s*(.+)$/);
    if (!match) {
      error = (index + 1) + '行目を「[00:00] 字幕」の形式で入力してください。';
      break;
    }
    const startMs = ((Number(match[1] || 0) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000;
    if (startMs < cues.at(-1)?.startMs) {
      error = (index + 1) + '行目の時刻が前の字幕より早くなっています。';
      break;
    }
    cues.push({ startMs, durationMs: 0, text: match[4] });
  }
  if (!error && !cues.length) error = '時刻付きの字幕を入力してください。';
  state.cues = error ? [] : cues;
  state.tracks = demo ? [{ label: '日本語', languageCode: 'ja' }] : [];
  el('issue').textContent = error;
  el('issue').hidden = !error;
  el('exportTitle').textContent = state.videoTitle;
  renderCuePreview(el('cueTape'), state.cues);
  el('exportCount').textContent = error ? '入力を確認してください' : '字幕全' + cues.length + '件';
  el('exportTiming').hidden = Boolean(error);
  el('exportTiming').textContent = 'SRT・VTT の終了時刻は次の字幕の開始時刻で補い、最後は3秒間に設定します。';
  document.querySelector('[data-format="obsidian"] small').textContent =
    state.videoIdentity ? '時刻リンク付き' : 'URLで時刻リンク';
  for (const button of buttons) button.disabled = Boolean(error);
}

function loadExample() {
  demo = true;
  el('title').value = sampleTitle;
  el('cueTape').querySelector('input').value = '0';
  el('source').value = '';
  el('captions').value = [
    '[00:00] 今日は一杯分のコーヒーを淹れます。',
    '[00:04] ペーパーの継ぎ目を折り、',
    '[00:07] ドリッパーに沿わせてセットします。',
    '[00:11] 粉を入れたら、表面を平らにならします。',
    '[00:16] 中心から少しずつお湯を注ぎます。',
    '[00:21] 粉が膨らむ様子を見ながら、しばらく待ちます。'
  ].join('\n');
  update();
}
el('example').addEventListener('click', loadExample);
document.querySelector('.source').addEventListener('input', event => {
  if (event.target === el('captions')) {
    if (demo && el('title').value === sampleTitle) el('title').value = '';
    demo = false;
  }
  update();
});
for (const button of buttons) {
  button.addEventListener('click', () => {
    update();
    if (button.disabled) return;
    try {
      saveFormat(button.dataset.format, state);
      if (button.dataset.format === 'pdf') return;
      el('result').textContent = translate('export.started', { format: button.querySelector('b').textContent });
    } catch (e) {
      el('result').textContent = e.message || translate('export.failed');
    }
    clearTimeout(toast);
    el('result').classList.add('show');
    toast = setTimeout(() => el('result').classList.remove('show'), 1900);
  });
}
loadExample();
