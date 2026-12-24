import { initializeDisplay } from './display.js';
import { bindExportDialog } from './export-dialog.js';
import { createBulkView } from './bulk-view.js';
import { bulkText } from './bulk-labels.js';
import { collectionTarget } from './bulk-youtube.js';
import { chooseCaption } from './caption-selection.js';
import { loadCaptionTrack } from './captions.js';
import { copyText, downloadTextFile, safeFilename } from './files.js';
import { translate } from './i18n.js';
import { beginLoad, isLoadCurrent } from './load-guard.js';
import {
  buildMarkdownTranscript,
  buildPlainTranscript,
  buildReadableTranscript,
  buildTimestampTranscript
} from './text.js';
import {
  clearDiagnostics,
  clearTranscript,
  getUiElements,
  initializeUi,
  renderDiagnostics,
  renderTrackOptions,
  renderTranscript,
  renderVideoMetadata,
  setActionButtonsDisabled,
  setContentVisible,
  setStatus,
  setupLanguageToggle,
  showToast
} from './ui.js';
import {
  readCurrentVideoIdentity,
  readVideoMetadata,
  seekVideo
} from './youtube.js';

const state = {
  tabId: null,
  videoTitle: '',
  videoUrl: '',
  videoIdentity: '',
  tracks: [],
  selectedTrackIndex: 0,
  manualCaption: null,
  loadGeneration: 0,
  cues: []
};

initializeUi();
const ui = getUiElements();
const batchRoot = document.getElementById('bulkPanel');
const batchSwitch = document.getElementById('bulkSwitch');
let batchTarget = null;
const batch = createBulkView(batchRoot, {
  busyChanged(busy) {
    batchSwitch.disabled = ui.refreshButton.disabled = busy;
    document.getElementById('switchDisplay').disabled = busy;
  }
});

function refreshBatchText() {
  batchSwitch.setAttribute('aria-expanded', String(!batchRoot.hidden));
  batchSwitch.querySelector('.playlist-label').textContent = bulkText(batchRoot.hidden ? 'open' : 'back');
  batch.translate();
}

function showCollection() {
  clearDiagnostics();
  setContentVisible(false);
  ui.statusCard.hidden = true;
  batch.open({ ...batchTarget, tabId: state.tabId });
  refreshBatchText();
}

const display = await initializeDisplay(loadCurrentVideo, key => showToast({ key })).catch(() => null);
if (display) {
  setupLanguageToggle();
  setupAutoCc();
  bindEvents();
  setActionButtonsDisabled(true);
  document.body.hidden = false;
  loadCurrentVideo();
}

function setupAutoCc() {
  const settings = new Map([
    ['transcriptSidecar.autoCc', ui.autoCc],
    ['transcriptSidecar.restoreCc', ui.restoreCc]
  ]);
  for (const [key, checkbox] of settings) {
    try {
      checkbox.checked = localStorage.getItem(key) === 'true';
    } catch { /* The choice still works for this view. */ }
    checkbox.addEventListener('change', () => {
      try {
        localStorage.setItem(key, String(checkbox.checked));
      } catch { /* Storage can be disabled. */ }
      if (checkbox === ui.autoCc && checkbox.checked && !ui.diagnostics.hidden) loadSelectedTrack();
    });
  }
  window.addEventListener('storage', event => {
    for (const [key, checkbox] of settings) {
      if (event.key === key || event.key === null) checkbox.checked = event.newValue === 'true';
    }
  });
}

function bindEvents() {
  batchSwitch.addEventListener('click', () => {
    if (batch.busy || !batchTarget) return;
    if (batchRoot.hidden) showCollection();
    else loadCurrentVideo();
  });
  document.getElementById('languageToggle').addEventListener('click', refreshBatchText);
  window.addEventListener('pagehide', () => batch.reset());
  bindExportDialog(ui, state, showToast);
  ui.refreshButton.addEventListener('click', loadCurrentVideo);

  ui.trackSelect.addEventListener('change', async () => {
    state.selectedTrackIndex = Number(ui.trackSelect.value);
    state.manualCaption = { video: state.videoIdentity, track: state.tracks[state.selectedTrackIndex] };
    await loadSelectedTrack();
  });

  ui.copyPlainButton.addEventListener('click', async () => {
    await runUserAction(
      () => copyText(buildPlainTranscript(state.cues)),
      'toast.copiedPlain'
    );
  });

  ui.copyReadableButton.addEventListener('click', async () => {
    await runUserAction(
      () => copyText(buildReadableTranscript(state.cues)),
      'toast.copiedReadable'
    );
  });

  ui.copyTimestampButton.addEventListener('click', async () => {
    await runUserAction(
      () => copyText(buildTimestampTranscript(state.cues)),
      'toast.copiedTimestamp'
    );
  });

  ui.copyMarkdownButton.addEventListener('click', async () => {
    await runUserAction(
      () => copyText(buildCurrentMarkdown()),
      'toast.copiedMarkdown'
    );
  });

  ui.downloadTxtButton.addEventListener('click', () => {
    runUserAction(
      () => downloadTextFile(
        `${safeFilename(state.videoTitle)}.txt`,
        buildReadableTranscript(state.cues)
      ),
      'toast.savedTxt'
    );
  });

  ui.downloadMarkdownButton.addEventListener('click', () => {
    runUserAction(
      () => downloadTextFile(
        `${safeFilename(state.videoTitle)}.md`,
        buildCurrentMarkdown()
      ),
      'toast.savedMd'
    );
  });

  ui.copyDiagnosticsButton.addEventListener('click', async () => {
    await runUserAction(
      () => copyText(ui.diagnosticsList.textContent),
      'toast.copiedDiagnostics'
    );
  });
}

async function loadCurrentVideo() {
  if (batch.busy) return;
  batch.reset();
  batchTarget = null;
  batchSwitch.hidden = true;
  ui.statusCard.hidden = false;
  const loadGeneration = beginLoad(state);

  try {
    resetTranscriptState();
    state.videoIdentity = '';
    clearDiagnostics();
    setContentVisible(false);
    setStatus({ key: 'status.loadingVideo' }, 'normal', true);

    const tab = display.tabId ? { id: display.tabId }
      : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (!isLoadCurrent(state, loadGeneration)) return;
    if (!tab?.id) throw createUiError('error.noTab');

    state.tabId = tab.id;

    const metadata = await readVideoMetadata(tab.id);
    if (!isLoadCurrent(state, loadGeneration)) return;
    if (!metadata) {
      throw createUiError('error.noMetadata');
    }

    batchTarget = collectionTarget(metadata.url);
    if (batchTarget && !metadata.isYouTubeVideo) {
      showCollection();
      return;
    }
    batchSwitch.hidden = !batchTarget;
    if (batchTarget) refreshBatchText();
    if (!metadata.isYouTubeVideo) {
      throw createUiError('error.notYouTube');
    }

    if (!metadata.videoIdentity) {
      throw createUiError('error.noMetadata');
    }

    state.videoTitle = metadata.title || 'YouTube Transcript';
    state.videoUrl = metadata.url || '';
    state.videoIdentity = metadata.videoIdentity;
    state.tracks = Array.isArray(metadata.tracks) ? metadata.tracks : [];
    if (state.manualCaption?.video !== metadata.videoIdentity) state.manualCaption = null;
    state.selectedTrackIndex = chooseCaption(state.tracks, state.manualCaption?.track,
      metadata.activeCaption, metadata.defaultCaption);

    if (!state.tracks.length) {
      throw createUiError('error.noTracks');
    }

    renderVideoMetadata(state.videoTitle, state.videoUrl);
    renderTrackOptions(state.tracks, state.selectedTrackIndex);
    setContentVisible(true);

    if (state.selectedTrackIndex < 0) {
      setStatus({ key: 'status.chooseCaption' }, 'normal', false);
      return;
    }
    await loadSelectedTrack(loadGeneration);
  } catch (error) {
    if (!isLoadCurrent(state, loadGeneration)) return;
    console.error(error);
    resetTranscriptState();
    setContentVisible(false);
    setStatus(normalizeErrorMessage(error), 'error', false);
  }
}

async function loadSelectedTrack(loadGeneration = beginLoad(state)) {
  const selectedTrackIndex = state.selectedTrackIndex;
  const expectedVideoIdentity = state.videoIdentity;
  const track = state.tracks[state.selectedTrackIndex];

  state.cues = [];
  setActionButtonsDisabled(true);
  clearTranscript();
  clearDiagnostics();
  if (!track?.baseUrl || !state.tabId || !expectedVideoIdentity) {
    setStatus({ key: 'error.trackLoadFailed' }, 'error', false);
    return;
  }

  // track.label comes from YouTube and is passed through untranslated.
  setStatus(
    { key: 'status.loadingTrack', params: { label: track.label } },
    'normal',
    true
  );

  try {
    const result = await loadCaptionTrack({
      tabId: state.tabId,
      track,
      availableTracks: state.tracks,
      expectedVideoIdentity,
      startCcRetry() {
        if (!ui.autoCc.checked || !isLoadCurrent(state, loadGeneration, selectedTrackIndex)) return false;
        setStatus({ key: 'status.waitingCc' }, 'normal', true);
        return { restoreCc: ui.restoreCc.checked };
      }
    });

    if (!isLoadCurrent(state, loadGeneration, selectedTrackIndex)) return;

    const currentVideoIdentity = await readCurrentVideoIdentity(state.tabId);
    if (!isLoadCurrent(state, loadGeneration, selectedTrackIndex)) return;
    if (!currentVideoIdentity || currentVideoIdentity !== expectedVideoIdentity) {
      throw createUiError('error.trackLoadFailed');
    }

    if (!result.cues.length) {
      console.warn('Transcript diagnostics:', result.diagnostics);
      renderDiagnostics(result.diagnostics);
      throw createUiError(ui.autoCc.checked ? 'error.bodyFetchFailed' : 'error.offerAutoCc');
    }

    state.cues = result.cues;

    console.info(
      `Transcript acquisition: ${result.method}; ${result.cues.length} cues`
    );

    renderTranscript(state.cues, handleSeek);
    setStatus(
      { key: 'status.loaded', params: { count: state.cues.length } },
      'success',
      false
    );
  } catch (error) {
    if (!isLoadCurrent(state, loadGeneration, selectedTrackIndex)) return;
    console.error(error);
    state.cues = [];
    clearTranscript();
    setStatus(normalizeErrorMessage(error), 'error', false);
  } finally {
    if (isLoadCurrent(state, loadGeneration, selectedTrackIndex)) {
      setActionButtonsDisabled(state.cues.length === 0);
    }
  }
}

async function handleSeek(startMs) {
  if (!state.tabId) return;

  try {
    const moved = await seekVideo(state.tabId, startMs, state.videoIdentity);
    if (!moved) showToast({ key: 'toast.seekFailed' });
  } catch (error) {
    console.error('Seek failed:', error);
    showToast({ key: 'toast.seekFailed' });
  }
}

function buildCurrentMarkdown() {
  const track = state.tracks[state.selectedTrackIndex] || {};

  return buildMarkdownTranscript({
    title: state.videoTitle,
    url: state.videoUrl,
    trackLabel: track.label,
    languageCode: track.languageCode,
    cues: state.cues
  });
}

function resetTranscriptState() {
  state.cues = [];
  clearTranscript();
  setActionButtonsDisabled(true);
}

/**
 * @param {() => unknown} action
 * @param {string} successKey translation key for the success toast
 */
async function runUserAction(action, successKey) {
  try {
    await action();
    showToast({ key: successKey });
  } catch (error) {
    console.error(error);
    showToast(normalizeErrorMessage(error));
  }
}

/**
 * Build an Error that carries its translation key, so the message can be
 * re-rendered if the user switches language while it is on screen.
 *
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 * @returns {Error}
 */
function createUiError(key, params) {
  const error = new Error(translate(key, params));
  error.i18nKey = key;
  error.i18nParams = params;
  return error;
}

/**
 * Messages thrown by files.js, mapped here so that module stays untouched.
 */
const FILE_ERROR_KEYS = new Map([
  ['コピーする字幕がありません', 'error.nothingToCopy'],
  ['保存する字幕がありません', 'error.nothingToSave']
]);

/**
 * Reduce any thrown value to something the UI can display.
 *
 * Returns a {key, params} descriptor when the text is ours to translate, and a
 * plain string when it is a browser-supplied message we must not rewrite.
 *
 * @param {unknown} error
 * @returns {string|{key: string, params?: Record<string, unknown>}}
 */
function normalizeErrorMessage(error) {
  if (error?.i18nKey) {
    return { key: error.i18nKey, params: error.i18nParams };
  }

  const message = error instanceof Error
    ? error.message
    : String(error || '');

  const fileErrorKey = FILE_ERROR_KEYS.get(message);
  if (fileErrorKey) return { key: fileErrorKey };

  if (/Cannot access contents of url|Cannot access a chrome|Missing host permission/i.test(message)) {
    return { key: 'error.noHostPermission' };
  }

  return message || { key: 'error.unknown' };
}
