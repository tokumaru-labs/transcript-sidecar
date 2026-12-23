import { formatTimestamp } from './text.js';
import { translate } from './i18n.js';

// Each segment corresponds to a caption or a video, in source order. Buckets cap the
// number of rendered elements even for long lecture series or full channels.
export function drawTrack(node, size, stateAt) {
  const resolution = Math.min(size, 128);
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < resolution; ++i) {
    const from = Math.floor(i * size / resolution);
    const until = Math.floor((i + 1) * size / resolution);
    const bar = document.createElement('i');
    bar.className = stateAt(from, until);
    fragment.append(bar);
  }
  node.replaceChildren(fragment);
}

export function renderCuePreview(container, cues) {
  const scrub = container.querySelector('input');
  const marks = container.querySelector('.ts-track');
  const current = container.querySelector('time');
  const text = container.querySelector('.ts-line');
  const max = Math.max(0, cues.length - 1);
  const active = Math.min(Number(scrub.value), max);
  scrub.max = String(max);
  scrub.disabled = max === 0;
  scrub.value = String(active);
  container.hidden = cues.length === 0;
  if (!cues.length) {
    current.textContent = text.textContent = '';
    marks.replaceChildren();
    scrub.removeAttribute('aria-valuetext');
    scrub.oninput = null;
    return;
  }
  function highlight() {
    const index = Number(scrub.value);
    const cue = cues[index];
    const stamp = formatTimestamp(cue.startMs);
    current.textContent = stamp;
    text.textContent = cue.text;
    text.title = cue.text;
    scrub.setAttribute('aria-valuetext', translate('export.position', { n:index + 1, total:cues.length, time:stamp }) + ' ' + cue.text);
    for (let i = 0; i < marks.children.length; ++i) {
      const end = Math.floor((i + 1) * cues.length / marks.children.length);
      const start = Math.floor(i * cues.length / marks.children.length);
      marks.children[i].className = end <= index ? 'past' : start <= index ? 'current' : '';
    }
  }
  drawTrack(marks, cues.length, () => '');
  scrub.oninput = highlight;
  highlight();
}
