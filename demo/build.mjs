import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const esbuild = require(process.env.ESBUILD_PATH || 'esbuild');
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const read = path => readFileSync(path, 'utf8');
const panel = read('sidepanel.html');
const dialog = panel.match(/<dialog [\s\S]*?<\/dialog>/)[0];
const deck = dialog.match(/<header class="ts-deck cue-head">[\s\S]*?<\/header>/)[0]
  .replace(/ *<button type="button" id="exportClose"[\s\S]+?<\/button>\s*\n/, '')
  .replace('保存形式を選ぶ', '字幕のプレビュー');
const menu = dialog.slice(dialog.indexOf('<div class="format-body">'),dialog.indexOf('</dialog>')).trimEnd()
  .replace('<div class="format-groups">', '<h2>形式を選んで保存</h2><div class="format-groups">');
const picker = panel.match(/<label class="theme-picker">[\s\S]*?<\/label>/)[0];
const mast = read('demo/mast.html').replace('<!-- theme -->', () => picker);
function build(mode, path, entry, name, extra = []) {
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [entry], bundle: true, write: false, target: 'chrome116', charset: 'utf8'
  });
  const styles = ['sidepanel.css', 'export.css', 'demo/demo.css', ...extra, 'theme.css'].map(read).join('\n');
  // Keep edits and any in-memory ZIP alive while trying the other demo.
  const header = mast.replace(/href="([^"]+)" data-page="(single|bulk)"/g, (_, href, pageName) =>
    pageName === mode ? 'aria-current="page"' :
      'href="' + href + '" target="_blank" rel="noopener" title="別タブで開く"');
  const page = read(path)
    .replace('<!-- mast -->', () => header)
    .replace('<!-- styles -->', () => '<style>' + styles + '</style>')
    .replace('<!-- deck -->', () => deck)
    .replace('<!-- menu -->', () => menu)
    .replace('<!-- script -->', () => '<script>' + outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');
  writeFileSync('demo/' + name, page);
}
build('single', 'demo/index.html', 'demo/demo.js', '書き出しを試す.html');
build('bulk', 'demo/bulk.html', 'demo/bulk-demo.js', '一括保存を試す.html', ['bulk.css','demo/bulk-demo.css']);
