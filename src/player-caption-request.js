import { getCaptionTrackIdentity, selectCaptionTrackByIdentity } from './silent-transcript.js';

/** Read only requests already made by this video's player. No webRequest
 * permission, network hook, or persistent cache.
 * The CC Sidecar report motivated this recovery route; see ACKNOWLEDGMENTS.md.
 */
export async function fetchPlayerCaptionRequest({ tabId, track, availableTracks, expectedVideoIdentity }, ccRetry) {
  const trackIdentity = getCaptionTrackIdentity(track);
  const selected = selectCaptionTrackByIdentity(availableTracks, trackIdentity);
  if (!selected || !expectedVideoIdentity) {
    return { ok: false, status: 0, body: '', errorCode: 'player-request-selection-unavailable' };
  }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: readPlayerCaptionRequest,
      args: [{ videoId: expectedVideoIdentity, trackIdentity, enableCc: Boolean(ccRetry),
        restoreCc: ccRetry?.restoreCc === true,
        languageCode: selected.languageCode || '', kind: selected.kind || '' }]
    });
    return results?.[0]?.result
      || { ok: false, status: 0, body: '', errorCode: 'player-request-page-unavailable' };
  } catch {
    // Chrome errors may contain page URLs. Return only a fixed diagnostic code.
    return { ok: false, status: 0, body: '', errorCode: 'player-request-page-unavailable' };
  }
}

// Self-contained: Chrome serializes this function into the page's MAIN world.
export async function readPlayerCaptionRequest(selected) {
  const failure = (errorCode, status = 0) => ({ ok: false, status, body: '', errorCode });
  const hosts = ['www.youtube.com', 'youtube.com', 'm.youtube.com'];
  const identityKeys = ['v', 'lang', 'kind', 'name', 'tlang'];
  function currentVideo() {
    const u = new URL(location.href);
    if (u.protocol !== 'https:' || !hosts.includes(u.hostname) || u.port) return '';
    return u.pathname === '/watch' ? u.searchParams.get('v') || ''
      : u.pathname.match(/^\/(?:shorts|live)\/([^/?#]+)$/)?.[1] || '';
  }
  function descriptor(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' || !hosts.includes(u.hostname) || u.port
        || u.username || u.password || u.pathname !== '/api/timedtext'
        || ['seq', 'sq', 'tseq'].some(k => u.searchParams.has(k))
        || identityKeys.some(k => u.searchParams.getAll(k).length > 1)) return null;
      const parts = identityKeys.map(k => u.searchParams.get(k) || '');
      if (parts[0] !== selected.videoId || !parts[1]) return null;
      return { url: u, key: JSON.stringify(parts) };
    } catch { return null; }
  }
  function currentTrack() {
    const player = document.getElementById('movie_player');
    const response = player?.getPlayerResponse?.();
    if (response?.videoDetails?.videoId !== selected.videoId
      || response?.playabilityStatus?.status !== 'OK') return null;
    const tracks = response?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (!Array.isArray(tracks)) return null;
    const matches = tracks.filter(t => t.vssId === selected.trackIdentity);
    if (matches.length !== 1 || matches[0].languageCode !== selected.languageCode
      || (matches[0].kind || '') !== selected.kind) return null;
    const d = descriptor(matches[0].baseUrl);
    if (!d || d.url.searchParams.get('lang') !== selected.languageCode
      || (d.url.searchParams.get('kind') || '') !== selected.kind) return null;
    // Two opaque track identities with the same URL selector are ambiguous.
    if (tracks.filter(t => descriptor(t.baseUrl)?.key === d.key).length !== 1) return null;
    return d;
  }
  // During a CC retry the player can send an empty prelude followed by the
  // actual track. Leave cue parsing and export formatting to the panel.
  function hasCaptionText(body) {
    const text = body.trimStart();
    if (text.startsWith('{')) {
      const data = JSON.parse(text);
      return data.events?.some(event => event.segs?.some(segment => segment.utf8?.trim()));
    }
    if (text.startsWith('<')) {
      const doc = new DOMParser().parseFromString(text, 'text/xml');
      return !doc.querySelector('parsererror') &&
        Array.from(doc.querySelectorAll('text, p')).some(node => node.textContent.trim());
    }
    return text.split(/\r?\n\s*\r?\n/).some(block => /-->[^\n]*\n[^\n]*\S/.test(block));
  }
  function recentRequests(entries, wanted, minStart) {
    const now = Date.now();
    const candidates = new Map();
    for (const entry of entries) {
      // Sidecar's own probes use fetch, never XHR. Exclude them even on retry.
      if (entry.initiatorType !== 'xmlhttprequest') continue;
      const d = descriptor(entry.name);
      if (!d || d.key !== wanted.key) continue;
      const expire = d.url.searchParams.get('expire');
      if (expire !== null && !(Number(expire) * 1000 > now)) continue;
      const age = performance.now() - entry.startTime;
      if (entry.startTime < minStart || !Number.isFinite(age) || age < 0 || age > 60 * 60 * 1000) continue;
      const previous = candidates.get(entry.name);
      if (!previous || entry.startTime > previous.startTime) candidates.set(entry.name, entry);
    }
    return [...candidates.values()].sort((a, b) => b.startTime - a.startTime).slice(0, 3);
  }
  let observer;
  let releaseCc;
  const activation = Symbol.for('transcriptSidecar.pendingCc');
  function createActivation(player, button) {
    const group = {
      videoId: selected.videoId, startTime: performance.now(), users: 0,
      restore: selected.restoreCc === true, finish
    };
    const relinquish = () => { group.restore = false; };
    // Look at each transition, including off/on within a single event turn.
    function checkChanges(records) {
      let value = button.getAttribute('aria-pressed');
      for (let i = records.length - 1; i >= 0; i--) {
        if (records[i].oldValue === 'true' && value !== 'true') relinquish();
        value = records[i].oldValue;
      }
    }
    let changes;
    if (group.restore) {
      changes = new MutationObserver(checkChanges);
      changes.observe(button, { attributes: true, attributeFilter: ['aria-pressed'], attributeOldValue: true });
      document.addEventListener('yt-navigate-start', relinquish, true);
    }
    function finish() {
      if (changes) {
        checkChanges(changes.takeRecords());
        changes.disconnect();
        document.removeEventListener('yt-navigate-start', relinquish, true);
      }
      if (button[activation] !== group) return;
      delete button[activation];
      if (group.restore && currentVideo() === group.videoId && button.isConnected &&
          player === document.getElementById('movie_player') &&
          player.getPlayerResponse?.()?.videoDetails?.videoId === group.videoId &&
          player.querySelector('button.ytp-subtitles-button') === button &&
          !player.classList.contains('ad-showing') && !button.disabled &&
          button.getAttribute('aria-disabled') !== 'true' && button.getAttribute('aria-pressed') === 'true') {
        button.click();
      }
    }
    return group;
  }
  try {
    if (!selected?.videoId || currentVideo() !== selected.videoId) {
      return failure('video-context-changed');
    }
    const wanted = currentTrack();
    if (!wanted) return failure('player-request-selection-unavailable');
    let minStart = 0;
    let pending = [];
    const attempted = new Map();
    function enqueue(entries) {
      pending = recentRequests([...pending, ...entries], wanted, minStart)
        .filter(entry => attempted.get(entry.name) !== entry.startTime);
    }
    let button;
    if (selected.enableCc) {
      const player = document.getElementById('movie_player');
      button = player.querySelector('button.ytp-subtitles-button');
      const pressed = button?.getAttribute('aria-pressed');
      if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true'
        || !button.getClientRects().length || player.classList.contains('ad-showing')
        || (pressed !== 'false' && pressed !== 'true')) {
        return failure('cc-control-unavailable');
      }
      // The page's Resource Timing buffer can already be full on a long video.
      // Listen before touching CC and keep only matching entries for this attempt.
      observer = new PerformanceObserver(batch => enqueue(batch.getEntries()));
      observer.observe({ type: 'resource' });
      // Overlapping loads share the original activation until the last one ends.
      let group = button[activation];
      if (group?.videoId !== selected.videoId) group = null;
      const turnOn = pressed === 'false' && !group;
      if (turnOn) {
        group = createActivation(player, button);
        button[activation] = group;
      }
      if (group) {
        group.users++;
        if (!selected.restoreCc) group.restore = false;
        minStart = group.startTime;
        releaseCc = () => { if (--group.users === 0) group.finish(); };
      }
      if (turnOn) button.click();
    }

    enqueue(performance.getEntriesByType('resource'));
    const deadline = performance.now() + 6000;
    let sawEnabled = button?.getAttribute('aria-pressed') === 'true';
    let count = 0;
    while (count < 3) {
      if (currentVideo() !== selected.videoId) return failure('video-context-changed');
      if (currentTrack()?.key !== wanted.key) return failure('player-request-selection-unavailable');
      if (button) {
        const enabled = button.getAttribute('aria-pressed') === 'true';
        if (!button.isConnected || (sawEnabled && !enabled)) return failure('cc-disabled');
        sawEnabled ||= enabled;
        if (performance.now() >= deadline) break;
      }
      const entry = pending.shift();
      if (!entry) {
        if (!button) break;
        await new Promise(resolve => setTimeout(resolve, 250));
        continue;
      }
      attempted.set(entry.name, entry.startTime);
      count++;
      try {
        // Preserve signed parameters exactly. Never rewrite fmt, signatures,
        // language, or credentials. Redirects must not widen the request scope.
        const response = await fetch(entry.name, {
          credentials: 'include', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(button ? Math.max(1, Math.ceil(deadline - performance.now())) : 8000)
        });
        const body = response.ok ? await response.text() : '';
        if (currentVideo() !== selected.videoId) return failure('video-context-changed');
        if (currentTrack()?.key !== wanted.key) return failure('player-request-selection-unavailable');
        if (body && (!button || hasCaptionText(body))) return { ok: true, status: response.status, body };
      } catch { /* No URLs or exception strings may escape into diagnostics. */ }
    }
    return failure(count ? 'player-request-empty-or-unavailable' : 'player-request-not-found');
  } catch {
    return failure('player-request-unavailable');
  } finally {
    observer?.disconnect();
    try {
      releaseCc?.();
    } catch { /* A disappearing player must not discard a loaded transcript. */ }
  }
}
