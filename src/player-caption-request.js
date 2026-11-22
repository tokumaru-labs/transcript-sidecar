import { getCaptionTrackIdentity, selectCaptionTrackByIdentity } from './silent-transcript.js';

/** Read only requests already made by this video's player. No webRequest
 * permission, network hook, persistent cache, or caption-setting change.
 * The CC Sidecar report motivated this recovery route; see ACKNOWLEDGMENTS.md.
 */
export async function fetchPlayerCaptionRequest({ tabId, track, availableTracks, expectedVideoIdentity }) {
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
      args: [{ videoId: expectedVideoIdentity, trackIdentity,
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
  try {
    if (!selected?.videoId || currentVideo() !== selected.videoId) {
      return failure('video-context-changed');
    }
    const wanted = currentTrack();
    if (!wanted) return failure('player-request-selection-unavailable');
    const now = Date.now();
    const candidates = new Map();
    const entries = performance.getEntriesByType('resource');
    for (const entry of entries) {
      // Sidecar's own probes use fetch, never XHR. Exclude them even on retry.
      if (entry.initiatorType !== 'xmlhttprequest') continue;
      const d = descriptor(entry.name);
      if (!d || d.key !== wanted.key) continue;
      const expire = d.url.searchParams.get('expire');
      if (expire !== null && !(Number(expire) * 1000 > now)) continue;
      const age = performance.now() - entry.startTime;
      if (!Number.isFinite(age) || age < 0 || age > 60 * 60 * 1000) continue;
      const previous = candidates.get(entry.name);
      if (!previous || entry.startTime > previous.startTime) candidates.set(entry.name, entry);
    }
    const latest = [...candidates.values()].sort((a, b) => b.startTime - a.startTime).slice(0, 3);
    if (!latest.length) return failure('player-request-not-found');
    for (const entry of latest) {
      if (currentVideo() !== selected.videoId) return failure('video-context-changed');
      if (currentTrack()?.key !== wanted.key) return failure('player-request-selection-unavailable');
      try {
        // Preserve signed parameters exactly. Never rewrite fmt, signatures,
        // language, or credentials. Redirects must not widen the request scope.
        const response = await fetch(entry.name, {
          credentials: 'include', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(8000)
        });
        const body = response.ok ? await response.text() : '';
        if (currentVideo() !== selected.videoId) return failure('video-context-changed');
        if (currentTrack()?.key !== wanted.key) return failure('player-request-selection-unavailable');
        if (body) return { ok: true, status: response.status, body };
      } catch { /* No URLs or exception strings may escape into diagnostics. */ }
    }
    return failure('player-request-empty-or-unavailable');
  } catch {
    return failure('player-request-unavailable');
  }
}
