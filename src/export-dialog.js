import { exportInput, createExport } from './export-formats.js';
import { downloadBlob } from './files.js';
import { translate } from './i18n.js';
import { printTranscript } from './print-transcript.js';
import { renderCuePreview } from './timeline.js';

export function saveFormat(format, state) {
  const input = exportInput(state);
  if (format === 'pdf') return printTranscript(input);
  const { name, blob } = createExport(format, input);
  downloadBlob(name, blob);
}

export function bindExportDialog(ui, state, showToast) {
  const dialog = ui.exportDialog;
  ui.exportButton.addEventListener('click', () => {
    if (!state.cues.length || ui.exportButton.disabled) return;
    ui.exportTitle.textContent = state.videoTitle;
    ui.exportCount.textContent = translate('export.count', { count: state.cues.length });
    const tape = dialog.querySelector('#cueTape');
    tape.querySelector('input').value = '0';
    renderCuePreview(tape, state.cues);
    ui.exportTiming.hidden = !state.cues.some(cue => !(cue.durationMs > 0));
    ui.exportError.hidden = true;
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  ui.exportClose.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    renderCuePreview(dialog.querySelector('#cueTape'), []);
    ui.exportTitle.textContent = '';
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      dialog.close();
      return;
    }
    const button = event.target.closest('[data-format]');
    if (!button || !dialog.open || !state.cues.length || ui.exportButton.disabled) return;
    try {
      const format = button.dataset.format;
      saveFormat(format, state);
      dialog.close();
      if (format !== 'pdf') {
        showToast({ key: 'export.started', params: { format: button.querySelector('b').textContent } });
      }
    } catch (error) {
      ui.exportError.textContent = error.message === translate('export.popupBlocked')
        ? error.message : translate('export.failed');
      ui.exportError.hidden = false;
      ui.exportError.scrollIntoView({ block: 'nearest' });
    }
  });
}
