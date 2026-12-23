/**
 * UI language handling for Transcript Sidecar.
 *
 * Scope: this module translates only the fixed wording the extension itself
 * renders. Video titles, video URLs, caption text, and YouTube-supplied caption
 * track labels are never translated or rewritten.
 *
 * The selection is stored in localStorage on the extension origin, so no
 * additional Chrome permission is required.
 */

const STORAGE_KEY = 'transcriptSidecar.uiLanguage';
const SUPPORTED_LANGUAGES = ['ja', 'en'];
const FALLBACK_LANGUAGE = 'en';

const MESSAGES = {
  ja: {
    'field.restoreCc': '自動でオンにしたCCを取得後にオフに戻す',
    'field.autoCc': '必要なときにYouTubeのCCを自動でオン',
    'status.waitingCc': 'YouTubeプレーヤーの字幕を待っています…',
    'error.offerAutoCc': '字幕本文を取得できませんでした。下の「必要なときにYouTubeのCCを自動でオン」を選ぶと再試行します。',
    'display.float': 'フローティングで開く',
    'display.dock': 'サイドパネルに戻す',
    'display.grip': '移動',
    'display.move': 'ドラッグまたは矢印キーで移動',
    'display.close': '閉じる',
    'display.failed': '表示を切り替えられませんでした。もう一度お試しください。',

    'header.refresh': '読み込み直す',
    'header.languageGroup': '表示言語',
    'header.theme': '配色',
    'header.themeTip': '配色を選択（自動はシステムの明暗設定に合わせます）',
    'header.system': '自動',
    'header.switchToJa': '日本語に切り替え',
    'header.switchToEn': '英語に切り替え',
    'header.jaSelected': '日本語を選択中',
    'header.enSelected': '英語を選択中',

    'app.tagline': 'YouTube字幕を、すぐコピー。',

    'status.idle': 'YouTube動画を開いて、拡張機能アイコンを押してください。',
    'status.loadingVideo': 'YouTube動画と字幕情報を読み込んでいます…',
    'track.choose': '字幕を選択',
    'status.chooseCaption': '再生中の字幕を特定できませんでした。使用する字幕を選択してください。',
    'status.loadingTrack': '「{label}」の字幕を読み込んでいます…',
    'status.loaded': '字幕を読み込みました：{count} セグメント',

    'diagnostics.summary': '診断情報',
    'diagnostics.copy': '診断情報をコピー',

    'field.captions': '字幕',
    'search.label': '字幕内検索',
    'search.count': '{count}件一致 · 前後の字幕も表示しています',
    'search.none': '一致する字幕はありません',

    'button.copyPlain': '全文をコピー',
    'button.copyReadable': '読みやすくコピー',
    'button.copyReadableHint': '内容は変えず、段落だけ整えます',
    'button.copyTimestamp': '時刻付きコピー',
    'button.copyMarkdown': 'Markdownコピー',
    'button.saveTxt': 'TXT保存',
    'button.saveMd': 'MD保存',
    'export.open': '全形式',
    'export.heading': '保存形式を選ぶ',
    'export.document': '文書',
    'export.notes': 'ノート',
    'export.subs': '字幕',
    'export.data': 'データ',
    'export.preview': '字幕のプレビュー',
    'export.previewHint': '左右に動かすと別の字幕を確認できます',
    'export.position': '{total}件中{n}件目　{time}',
    'export.scope': '保存対象は全字幕',
    'export.count': '字幕全{count}件',
    'export.local': '端末内で処理',
    'export.text': 'テキスト',
    'export.txt': '読みやすい段落',
    'export.md': '見出しと時刻',
    'export.obsidian': '時刻リンク付き',
    'export.docx': '編集用の文書',
    'export.pdf': '印刷から保存',
    'export.csv': '字幕ごとに1行',
    'export.srt': '動画編集用の字幕',
    'export.vtt': 'Web用の字幕',
    'export.json': '時刻と本文',
    'export.timing': 'SRT・VTT で終了時刻がない場合は、次の字幕の開始時刻で補います。次の字幕がなければ3秒間に設定します。',
    'export.printAgain': '印刷・PDFに保存',
    'export.started': '{format} のダウンロードを開始しました',
    'export.popupBlocked': '印刷用のタブを開けませんでした。ポップアップの設定を確認してください。',
    'export.failed': '書き出せませんでした。もう一度お試しください。',

    'transcript.heading': 'Transcript',
    'transcript.segments': '{count}件',
    'transcript.seekTitle': 'この位置から再生',

    'footer.headline': 'アカウント不要。トラッキングなし。外部字幕サーバーなし。',
    'footer.note': '字幕データは、この拡張機能から第三者サーバーへ送信しません。',
    'footer.publisher': 'Tokumaru Labsによるオープンソースツール。',

    'toast.copiedPlain': '全文をコピーしました',
    'toast.copiedReadable': '読みやすい段落でコピーしました',
    'toast.copiedTimestamp': 'タイムスタンプ付きでコピーしました',
    'toast.copiedMarkdown': 'Markdownをコピーしました',
    'toast.savedTxt': 'TXTを保存しました',
    'toast.savedMd': 'Markdownを保存しました',
    'toast.copiedDiagnostics': '診断情報をコピーしました',
    'toast.seekFailed': '動画位置を変更できませんでした',

    'error.noTab': '現在のタブを取得できませんでした。',
    'error.noMetadata': '動画情報を取得できませんでした。ページを再読み込みして、もう一度試してください。',
    'error.notYouTube': 'YouTube の動画、チャンネル、再生リストを開いてから、拡張機能アイコンを押してください。',
    'error.noTracks': 'この動画には取得できる字幕が見つかりませんでした。現在は字幕付き動画に対応しています。',
    'error.trackLoadFailed': '字幕トラックを読み込めませんでした。',
    'error.bodyFetchFailed': '字幕本文を取得できませんでした。YouTubeで選択した言語のCC字幕をオンにして動画を再生し、右上の↻で再試行してください。限定動画は視聴権限のあるアカウントでログインが必要です。',
    'error.noHostPermission': 'YouTubeページへのアクセス権がありません。拡張機能を再読み込みして、YouTubeページを更新してください。',
    'error.nothingToCopy': 'コピーする字幕がありません',
    'error.nothingToSave': '保存する字幕がありません',
    'error.unknown': '不明なエラーが発生しました。'
  },

  en: {
    'field.restoreCc': 'Turn CC back off after retrieval if Sidecar turned it on',
    'field.autoCc': 'Turn on YouTube CC automatically when needed',
    'status.waitingCc': 'Waiting for captions from the YouTube player…',
    'error.offerAutoCc': 'Could not load captions. Select “Turn on YouTube CC automatically when needed” below to retry.',
    'display.float': 'Open floating panel',
    'display.dock': 'Back to Side Panel',
    'display.grip': 'Move',
    'display.move': 'Drag or use the arrow keys to move',
    'display.close': 'Close',
    'display.failed': 'Could not switch views. Please try again.',

    'header.refresh': 'Reload',
    'header.languageGroup': 'Display language',
    'header.theme': 'Theme',
    'header.themeTip': 'Choose a theme. System follows your device appearance.',
    'header.system': 'System',
    'header.switchToJa': 'Switch to Japanese',
    'header.switchToEn': 'Switch to English',
    'header.jaSelected': 'Japanese selected',
    'header.enSelected': 'English selected',

    'app.tagline': 'Copy YouTube transcripts instantly.',

    'status.idle': 'Open a YouTube video, then click the extension icon.',
    'status.loadingVideo': 'Loading video and caption details…',
    'track.choose': 'Select captions',
    'status.chooseCaption': 'Could not identify the current player captions. Select a track to use.',
    'status.loadingTrack': 'Loading captions for “{label}”…',
    'status.loaded': 'Transcript loaded: {count} segments',

    'diagnostics.summary': 'Diagnostics',
    'diagnostics.copy': 'Copy diagnostics',

    'field.captions': 'Captions',
    'search.label': 'Search transcript',
    'search.count': 'Matches: {count} · Includes surrounding captions',
    'search.none': 'No matching captions',

    'button.copyPlain': 'Copy full transcript',
    'button.copyReadable': 'Copy readable',
    'button.copyReadableHint': 'Keeps the wording and adds paragraph breaks',
    'button.copyTimestamp': 'Copy with timestamps',
    'button.copyMarkdown': 'Copy as Markdown',
    'button.saveTxt': 'Save TXT',
    'button.saveMd': 'Save MD',
    'export.open': 'All formats',
    'export.heading': 'Choose a format',
    'export.document': 'Docs',
    'export.notes': 'Notes',
    'export.subs': 'Subtitles',
    'export.data': 'Data',
    'export.preview': 'Preview a caption',
    'export.previewHint': 'Drag or use the arrow keys to preview captions',
    'export.position': '{n} of {total} at {time}',
    'export.scope': 'Exports all captions',
    'export.count': 'All {count} captions',
    'export.local': 'On this device',
    'export.text': 'Text',
    'export.txt': 'Paragraphs',
    'export.md': 'With timestamps',
    'export.obsidian': 'Time links',
    'export.docx': 'Editable document',
    'export.pdf': 'Save via print',
    'export.csv': 'One per row',
    'export.srt': 'Video subtitles',
    'export.vtt': 'Web subtitles',
    'export.json': 'Times and text',
    'export.timing': 'For SRT and VTT, missing end times use the next start time or three seconds for the last caption.',
    'export.printAgain': 'Print / Save as PDF',
    'export.started': 'Started {format} download',
    'export.popupBlocked': 'Could not open the print tab. Check your pop-up settings.',
    'export.failed': 'Could not export the transcript. Please try again.',

    'transcript.heading': 'Transcript',
    'transcript.segments': '{count} segments',
    'transcript.seekTitle': 'Play from here',

    'footer.headline': 'No account. No tracking. No external server.',
    'footer.note': 'This extension never sends transcript data to a third-party server.',
    'footer.publisher': 'An open-source tool by Tokumaru Labs.',

    'toast.copiedPlain': 'Full transcript copied',
    'toast.copiedReadable': 'Copied as readable paragraphs',
    'toast.copiedTimestamp': 'Copied with timestamps',
    'toast.copiedMarkdown': 'Markdown copied',
    'toast.savedTxt': 'TXT saved',
    'toast.savedMd': 'Markdown saved',
    'toast.copiedDiagnostics': 'Diagnostics copied',
    'toast.seekFailed': 'Could not change the playback position',

    'error.noTab': 'Could not read the current tab.',
    'error.noMetadata': 'Could not read video details. Reload the page and try again.',
    'error.notYouTube': 'Open a YouTube video, channel or playlist, then click the extension icon.',
    'error.noTracks': 'No captions were found for this video. Videos with captions are supported.',
    'error.trackLoadFailed': 'Could not load the caption track.',
    'error.bodyFetchFailed': 'Captions could not be loaded. Play the video with YouTube CC enabled in the selected language, then press ↻ to retry. Restricted videos require a signed-in YouTube account with access.',
    'error.noHostPermission': 'No access to the YouTube page. Reload the extension, then refresh the YouTube page.',
    'error.nothingToCopy': 'There is no transcript to copy',
    'error.nothingToSave': 'There is no transcript to save',
    'error.unknown': 'An unknown error occurred.'
  }
};

let currentLanguage = resolveInitialLanguage();

/**
 * @returns {'ja'|'en'}
 */
export function getLanguage() {
  return currentLanguage;
}

/**
 * @returns {string[]}
 */
export function getSupportedLanguages() {
  return [...SUPPORTED_LANGUAGES];
}

/**
 * Change the active UI language and persist the choice.
 *
 * @param {string} language
 * @returns {'ja'|'en'} the language actually in effect
 */
export function setLanguage(language) {
  if (!SUPPORTED_LANGUAGES.includes(language)) return currentLanguage;

  currentLanguage = language;
  syncDocumentLanguage();

  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage can be unavailable (e.g. blocked site data). The selection still
    // applies for this session.
  }

  return currentLanguage;
}

/**
 * Look up a UI string, substituting {placeholder} tokens.
 *
 * Falls back to English, then to the key itself, so a missing entry can never
 * blank out the interface.
 *
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 * @returns {string}
 */
export function translate(key, params) {
  const template = MESSAGES[currentLanguage]?.[key]
    ?? MESSAGES[FALLBACK_LANGUAGE]?.[key]
    ?? key;

  return applyParams(template, params);
}

/**
 * Keep <html lang> aligned with the active UI language.
 */
export function syncDocumentLanguage() {
  document.documentElement.lang = currentLanguage;
}

function applyParams(template, params) {
  if (!params) return template;

  return String(template).replace(/\{(\w+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(params, name)
      ? String(params[name])
      : match
  ));
}

function resolveInitialLanguage() {
  return readStoredLanguage() || detectPreferredLanguage();
}

function readStoredLanguage() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return SUPPORTED_LANGUAGES.includes(stored) ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Decide the initial language from the browser's single most-preferred locale.
 *
 * Only the top entry is considered: a Japanese tag further down the list means
 * the user merely accepts Japanese, not that they prefer it.
 */
function detectPreferredLanguage() {
  const preferredLanguage = navigator.languages?.[0]
    || navigator.language
    || FALLBACK_LANGUAGE;

  return String(preferredLanguage).toLowerCase().startsWith('ja')
    ? 'ja'
    : FALLBACK_LANGUAGE;
}
