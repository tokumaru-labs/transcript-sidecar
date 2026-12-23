// Injected in the top frame's isolated world. Chrome serializes this function.
function mountFloating(frameUrl, token) {
  const existing = globalThis.transcriptSidecarFloating;
  if (existing?.host.isConnected) {
    existing.focus();
    return existing.ready;
  }
  existing?.dispose();

  const host = document.createElement('div');
  host.setAttribute('data-transcript-sidecar-floating', '');
  host.style.cssText = [
    'all: initial !important', 'display: block !important', 'position: fixed !important',
    'z-index: 2147483647 !important', 'width: min(374px, 100vw) !important',
    'height: min(620px, 82vh) !important', 'overflow: hidden !important',
    'border-radius: 12px !important', 'box-shadow: 0 5px 28px #0006 !important'
  ].join(';');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    .view { height: 100%; display: flex; flex-direction: column; color-scheme: light dark; }
    .bar { display: flex; padding: 4px 8px; background: #fbfaf6; color: #222; border-bottom: 1px solid #222; }
    .bar[data-theme="dark"] { background: #101d30; color: #bfccdc; border-bottom-color: #324155; }
    button { font: 13px system-ui, sans-serif; color: inherit; border: 0; border-radius: 4px;
      background: transparent; padding: 4px 8px; cursor: pointer; }
    .grip { flex: 1; text-align: left; cursor: grab; touch-action: none; user-select: none; }
    .grip:active { cursor: grabbing; }
    iframe { display: block; width: 100%; flex: 1; min-height: 0; border: 0; }
  `;
  const view = document.createElement('div');
  view.className = 'view';
  const bar = document.createElement('div');
  bar.className = 'bar';
  const grip = document.createElement('button');
  grip.className = 'grip';
  const close = document.createElement('button');
  close.textContent = '×';
  bar.append(grip, close);
  const frame = document.createElement('iframe');
  frame.title = 'Transcript Sidecar';
  frame.allow = 'clipboard-write';
  frame.src = frameUrl;
  view.append(bar, frame);
  shadow.append(style, view);

  let x = 0;
  let y = 16;
  let port;
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const timer = setTimeout(dispose, 8000);

  function layout() {
    const { width, height } = host.getBoundingClientRect();
    x = Math.max(0, Math.min(x, innerWidth - width));
    y = Math.max(0, Math.min(y, innerHeight - height));
    host.style.setProperty('left', x + 'px', 'important');
    host.style.setProperty('top', y + 'px', 'important');
  }

  let drag = null;
  function savePosition() {
    port?.postMessage({ type: 'position', x, y });
  }
  grip.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    grip.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, offsetX: event.clientX - x, offsetY: event.clientY - y };
    frame.style.pointerEvents = 'none';
  });
  grip.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    x = event.clientX - drag.offsetX;
    y = event.clientY - drag.offsetY;
    layout();
  });
  grip.addEventListener('lostpointercapture', () => {
    drag = null;
    frame.style.pointerEvents = '';
    savePosition();
  });
  const steps = { ArrowUp: [0, -12], ArrowDown: [0, 12], ArrowLeft: [-12, 0], ArrowRight: [12, 0] };
  grip.addEventListener('keydown', event => {
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const [dx, dy] = steps[event.key];
    x += dx;
    y += dy;
    layout();
    savePosition();
  });
  close.addEventListener('click', dispose);

  function dispose() {
    clearTimeout(timer);
    chrome.runtime.onConnect.removeListener(connect);
    window.removeEventListener('resize', layout);
    document.removeEventListener('yt-navigate-finish', onNavigate);
    window.removeEventListener('popstate', onNavigate);
    host.remove();
    if (globalThis.transcriptSidecarFloating?.host === host) delete globalThis.transcriptSidecarFloating;
    resolveReady(false);
  }

  function videoKey() {
    const url = new URL(location.href);
    const key = url.pathname === '/watch' ? url.pathname + '?' + url.searchParams.get('v') : url.pathname;
    return key + '#' + (url.searchParams.get('list') || '');
  }
  let video = videoKey();
  function onNavigate() {
    const next = videoKey();
    if (next === video) return;
    video = next;
    port?.postMessage({ type: 'reload' });
  }

  function connect(candidate) {
    if (candidate.name !== token || candidate.sender?.id !== chrome.runtime.id || port) {
      candidate.disconnect();
      return;
    }
    port = candidate;
    port.onDisconnect.addListener(dispose);
    port.onMessage.addListener(message => {
      switch (message.type) {
        case 'theme':
          // Only style the grip. The iframe must keep receiving system scheme changes.
          bar.dataset.theme = message.theme === 'dark' ? 'dark' : 'editorial';
          break;
        case 'restore':
          if (Number.isFinite(message.x) && Number.isFinite(message.y)) {
            x = message.x;
            y = message.y;
          }
          layout();
          clearTimeout(timer);
          resolveReady(true);
          break;
        case 'labels':
          grip.textContent = '⠿  ' + message.grip;
          grip.title = message.move;
          grip.setAttribute('aria-label', message.move);
          close.title = message.close;
          close.setAttribute('aria-label', message.close);
          break;
        case 'close':
          dispose();
          break;
      }
    });
    port.postMessage({ type: 'connected' });
  }

  chrome.runtime.onConnect.addListener(connect);
  window.addEventListener('resize', layout);
  document.addEventListener('yt-navigate-finish', onNavigate);
  window.addEventListener('popstate', onNavigate);
  globalThis.transcriptSidecarFloating = { host, ready, dispose, focus: () => frame.focus() };
  document.documentElement.append(host);
  x = innerWidth - host.getBoundingClientRect().width - 16;
  layout();
  return ready;
}

export function supportsFloating(url = '') {
  return /^https:\/\/(?:www\.|m\.)?youtube\.com\//.test(url);
}

export async function openFloating(tab) {
  if (!tab?.id || !supportsFloating(tab.url)) throw new Error('unsupported-tab');
  const token = crypto.randomUUID();
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: mountFloating,
    args: [chrome.runtime.getURL('sidepanel.html#' + token), token]
  });
  if (!result) throw new Error('floating-unavailable');
}
