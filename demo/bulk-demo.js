import { createBulkView } from '../src/bulk-view.js';
import { setLanguage } from '../src/i18n.js';
import { normalizeCueList } from '../src/text.js';
import { pause } from '../src/bulk-archive.js';
import { bindTheme } from '../src/theme.js';

bindTheme();
setLanguage('ja');
const el = id => document.getElementById(id);
function setBusy(active) {
  el('example').disabled = el('import').disabled = active;
}
const panel = createBulkView(el('bulkPanel'), {
  busyChanged: setBusy,
  async localLoad(item, signal) {
    await pause(80, signal);
    if (item.file) {
      try {
        const data = JSON.parse(await item.file.text());
        if (!Array.isArray(data.cues) || data.cues.some(c => !Number.isFinite(c?.startMs)
          || c.startMs < 0 || typeof c.text !== 'string' || !Number.isFinite(c.durationMs))) throw new Error();
        const cues = normalizeCueList(data.cues);
        if (!cues.length) return { skip: 'noCaptions' };
        const url = typeof data.url === 'string' && /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(data.url)
          ? data.url : '';
        const input = { title: item.title, url, cues, trackLabel: typeof data.trackLabel === 'string' ? data.trackLabel : '',
          languageCode: typeof data.languageCode === 'string' ? data.languageCode : '' };
        return { input };
      } catch { throw new Error('invalidFile'); }
    }
    if (!item.lines.length) return { skip: 'noCaptions' };
    return { input: { title: item.title, url: '', trackLabel: '日本語', languageCode: 'ja',
      cues: item.lines.map((text, i) => ({ startMs: i * 5400, durationMs: 5000, text })) } };
  }
});

function samples() {
  const series = [
    ['ハンドドリップの基本', '今日は一杯分のコーヒーを淹れます。', 'ペーパーをセットして、粉の表面を平らにならします。'],
    ['豆の挽き方を比べる', '粗挽きと中挽きの豆を並べてみました。', '今日は同じ量のお湯を使って、味の違いを確かめます。'],
    ['お湯の温度と香り', '同じ豆を使い、温度だけを変えます。', '香りの印象をノートに書き留めておきましょう。'],
    ['蒸らしの時間を測る', 'タイマーを用意しましょう。', '中心からゆっくりとお湯を注ぎます。'],
    ['ミルクを泡立てるコツ', '今日はカフェラテを作ります。', 'きめの細かい泡を目指しましょう。'],
    ['氷で仕上げるアイスコーヒー', 'サーバーに氷を入れておきます。', 'コーヒーを注ぎ、くるりと回して冷やします。'],
    ['テイスティングノートの作り方', '今日の一杯を振り返ってみましょう。', '豆の名前と淹れ方、味の感想を記録します。'],
    ['店内の風景（字幕なし）']
  ];
  el('issue').hidden = true;
  panel.setLocal('朝の一杯 ｜ コーヒー入門', series.map(([title, ...lines], i) => ({
    id: 'sample' + i, title, lines
  })));
}

el('example').addEventListener('click', samples);
el('import').addEventListener('click', () => el('files').click());
el('files').addEventListener('change', () => {
  const files = Array.from(el('files').files);
  el('files').value = '';
  if (!files.length || panel.busy) return;
  panel.setLocal('Transcript Sidecar', files.map((file, i) =>
    ({ id: 'local' + i, title: file.name.replace(/\.json$/i, ''), file })), 'local');
});
samples();
