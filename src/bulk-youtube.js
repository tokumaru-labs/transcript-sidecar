import { parseCaptionBody } from './caption-parsers.js';
import { parseTranscriptPanelBody, findTranscriptPanelRequest } from './silent-transcript.js';

const origin = 'https://www.youtube.com';
const videoId = /^[A-Za-z0-9_-]{11}$/;
const channelPath = /^\/(@[^/?#]+|(?:channel|c|user)\/[^/?#]+)(?:\/(videos|featured|streams|shorts|playlists|posts|about|podcasts))?\/?$/;
const sections = ['videos', 'shorts', 'streams'];

export function collectionTarget(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (!['https://www.youtube.com','https://youtube.com','https://m.youtube.com'].includes(url.origin)) return null;
  if (['/playlist', '/watch'].includes(url.pathname)) {
    const list = url.searchParams.get('list') || '';
    return /^[\w-]{2,128}$/.test(list) ? { kind: 'playlist', path: '/playlist?list=' + list, list } : null;
  }
  const match = url.pathname.match(channelPath);
  if (!match) return null;
  return { kind: 'channel', path: '/' + match[1],
    section: sections.includes(match[2]) ? match[2] : 'videos' };
}

// Extract balanced JSON only. No execution of page scripts and no embedded resource loads.
export function readPageObject(html, marker) {
  const found = marker.exec(html);
  if (!found) return null;
  const start = found.index + found[0].length;
  if (html[start] !== '{') return null;
  let quoted = false;
  let depth = 0;
  for (let i = start; i < html.length; ++i) {
    const c = html[i];
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

const pageData = html => readPageObject(html, /\bvar\s+ytInitialData\s*=\s*/);
const pageContext = html => readPageObject(html, /"INNERTUBE_CONTEXT"\s*:\s*/);
const textValue = value => value?.content || value?.simpleText || value?.runs?.map(r => r.text).join('') || '';

async function request(url, signal, body) {
  signal.throwIfAborted();
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), 20000);
  const cancel = () => timer.abort();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const response = await fetch(url, {
      signal: timer.signal, credentials: 'omit', cache: 'no-store', redirect: 'error',
      referrerPolicy: 'no-referrer',
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    if (response.status === 429) throw new Error('limited');
    if (!response.ok) throw new Error('networkError');
    return await response.text();
  } catch (error) {
    if (timer.signal.aborted && !signal.aborted) throw new Error('timedOut');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}

// YouTube's list and transcript actions belong to the current YouTube origin.
// Use the extension's isolated world so page scripts cannot supply or replace the fetch function.
async function requestFromTab(tabId, endpoint, fields, signal) {
  signal.throwIfAborted();
  const [reply] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'ISOLATED',
    args: [endpoint, fields],
    func: async (action, payload) => {
      if (!['https://www.youtube.com', 'https://m.youtube.com', 'https://youtube.com'].includes(location.origin)
        || !['browse', 'get_panel'].includes(action)) return null;
      try {
        const url = location.origin + '/youtubei/v1/' + action + '?prettyPrint=false';
        const response = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
          credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(20000)
        });
        return { status: response.status, text: response.ok ? await response.text() : '' };
      } catch (error) { return { status: 0, timeout: error.name === 'TimeoutError' }; }
    }
  });
  signal.throwIfAborted();
  if (!reply?.result) throw new Error('mismatch');
  if (reply.result.status === 429) throw new Error('limited');
  if (reply.result.timeout) throw new Error('timedOut');
  if (!reply.result.text) throw new Error('networkError');
  return reply.result.text;
}

async function youtubeData(endpoint, fields, signal, tabId) {
  const text = tabId ? await requestFromTab(tabId, endpoint, fields, signal)
    : await request(origin + '/youtubei/v1/' + endpoint + '?prettyPrint=false', signal, fields);
  try { return JSON.parse(text); } catch { throw new Error('formatError'); }
}

function listingEntry(wrapper) {
  const content = wrapper?.richItemRenderer?.content || wrapper || {};
  const card = content.lockupViewModel;
  const shorts = content.shortsLockupViewModel;
  const video = content.playlistVideoRenderer || content.gridVideoRenderer || content.videoRenderer;
  const lockup = card?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' ? card : null;
  const id = lockup?.contentId || video?.videoId || shorts?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId;
  if (typeof id !== 'string' || !videoId.test(id)) return null;
  const name = textValue(lockup?.metadata?.lockupMetadataViewModel?.title) ||
    textValue(video?.title) || textValue(shorts?.overlayMetadata?.primaryText);
  return { id, title: String(name || id).replace(/\s+/g, ' ').trim(),
    url: origin + '/watch?v=' + id, unavailable: video?.isPlayable === false };
}

function verifyList(node, list) {
  if (!node || !list) return;
  if ((node.playlistId && node.playlistId !== list)
    || (node.targetId && node.targetId !== list && node.targetId !== 'playlist-video-list')) {
    throw new Error('mismatch');
  }
}

// Walk only list containers, never sidebars, recommendations, search results or links in titles.
export function parseListing(contents, list) {
  if (!Array.isArray(contents)) throw new Error('formatError');
  const videos = new Map();
  let token = '';
  function read(entries) {
    for (const item of entries) {
      verifyList(item?.itemSectionRenderer, list);
      verifyList(item?.playlistVideoListRenderer, list);
      const nested = item?.itemSectionRenderer?.contents || item?.playlistVideoListRenderer?.contents
        || item?.gridRenderer?.items || item?.richGridRenderer?.contents;
      if (Array.isArray(nested)) { read(nested); continue; }
      const more = item?.continuationItemRenderer?.continuationEndpoint
        || item?.continuationItemViewModel?.continuationCommand?.innertubeCommand;
      if (more) {
        const api = more.commandMetadata?.webCommandMetadata?.apiUrl;
        if ((!api || api === '/youtubei/v1/browse') && typeof more.continuationCommand?.token === 'string') {
          token = more.continuationCommand.token;
        }
        continue;
      }
      const entry = listingEntry(item);
      if (entry && !videos.has(entry.id)) videos.set(entry.id, entry);
    }
  }
  read(contents);
  if (contents.length && !videos.size && !token) throw new Error('formatError');
  return { items: [...videos.values()], token };
}

export async function openCollection(target, signal) {
  const path = target.kind === 'channel' ? target.path + '/' + target.section : target.path;
  const html = await request(origin + path, signal);
  const data = pageData(html);
  const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
  const current = tabs.map(tab => tab.tabRenderer).find(tab => tab?.selected);
  const tabPath = tab => tab?.endpoint?.commandMetadata?.webCommandMetadata?.url || '';
  const channel = target.kind === 'channel';
  if (!current || !current.content) throw new Error('formatError');
  if (channel && !tabPath(current).split('?')[0].endsWith('/' + target.section)) throw new Error('mismatch');
  const metadata = data.metadata;
  const title = (channel ? metadata?.channelMetadataRenderer : metadata?.playlistMetadataRenderer)?.title
    || data?.header?.pageHeaderRenderer?.pageTitle || target.path;
  if (!channel) {
    const listId = data.header?.playlistHeaderRenderer?.playlistId;
    if (listId && listId !== target.list) throw new Error('mismatch');
  }
  const available = channel ? sections.filter(s => tabs.some(t => tabPath(t.tabRenderer).split('?')[0].endsWith('/' + s))) : [];
  let contents = current.content.richGridRenderer?.contents || current.content.sectionListRenderer?.contents;
  if (!channel && Array.isArray(contents)) {
    // The page and the actual playlist can each have a continuation. Only follow
    // the one inside the selected playlist, never the outer page's suggestions.
    const lists = contents.map(row => row.itemSectionRenderer).filter(Boolean);
    const section = lists.find(s => s.targetId === target.list)
      || lists.find(s => s.targetId === 'playlist-video-list' || s.contents?.some(row => row.playlistVideoListRenderer))
      || (lists.length === 1 ? lists[0] : null);
    if (section) {
      verifyList(section, target.list);
      contents = section.contents;
    } else if (lists.length) throw new Error('mismatch');
  }
  const { items, token } = parseListing(contents, target.list);
  const notice = (data.alerts || []).map(alert =>
    textValue((alert.alertWithButtonRenderer || alert.alertRenderer)?.text)).filter(Boolean).join(' ');
  return { title, items, available, notice, context: pageContext(html), token, target, seen: new Set() };
}

export async function continueCollection(feed, signal) {
  const { token, context } = feed;
  if (!token || !context?.client || feed.seen.has(token)) throw new Error('formatError');
  const data = await youtubeData('browse', { context, continuation: token }, signal, feed.target.tabId);
  const actions = [...(data.onResponseReceivedActions || []), ...(data.onResponseReceivedEndpoints || [])];
  const more = actions.map(a => a.appendContinuationItemsAction).find(a => Array.isArray(a?.continuationItems));
  verifyList(more, feed.target.list);
  const next = parseListing(more?.continuationItems, feed.target.list);
  if (next.token && (next.token === token || feed.seen.has(next.token))) throw new Error('formatError');
  feed.seen.add(token);
  feed.token = next.token;
  return next.items;
}

function findObjects(tree, key) {
  const found = [];
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 50) return;
    if (Object.hasOwn(node, key)) found.push(node[key]);
    for (const value of Object.values(node)) visit(value, depth + 1);
  };
  visit(tree, 0);
  return found;
}

function transcriptRequest(data) {
  const commands = findObjects(data, 'videoDescriptionTranscriptSectionRenderer')
    .map(section => section?.primaryButton?.buttonRenderer?.command?.commandExecutorCommand?.commands || []);
  const request = findTranscriptPanelRequest(commands);
  if (request?.panelId?.toLowerCase().includes('transcript')) return request;
  const update = findObjects(data, 'updateEngagementPanelContentCommand')
    .find(c => c?.contentSourcePanelIdentifier?.tag === 'PAmodern_transcript_view');
  return update?.globalConfiguration?.params
    ? { panelId: update.contentSourcePanelIdentifier.tag, params: update.globalConfiguration.params } : null;
}

function defaultTrack(renderer) {
  const tracks = renderer?.captionTracks || [];
  const audio = renderer?.audioTracks?.[renderer?.defaultAudioTrackIndex ?? 0];
  return tracks[audio?.defaultCaptionTrackIndex] || (tracks.length === 1 ? tracks[0] : null);
}

export function verifiedCaptionURL(track, id) {
  let url;
  try { url = new URL(track?.baseUrl); } catch { throw new Error('mismatch'); }
  if (![origin, 'https://youtube.com','https://m.youtube.com'].includes(url.origin)
    || url.username || url.password || url.pathname !== '/api/timedtext'
    || url.searchParams.getAll('v').length !== 1 || url.searchParams.get('v') !== id) throw new Error('mismatch');
  url.searchParams.set('fmt', 'json3');
  return url.href;
}

// Public page defaults only. No cookies, tab switching, playback, automatic CC or session replay.
export async function loadPublicTranscript(item, signal, tabId) {
  if (item.unavailable) return { skip: 'unavailable' };
  if (!videoId.test(item.id) || item.url !== origin + '/watch?v=' + item.id) throw new Error('mismatch');
  const html = await request(item.url, signal);
  const player = readPageObject(html, /\bvar\s+ytInitialPlayerResponse\s*=\s*/);
  if (!player) throw new Error('formatError');
  if (player.playabilityStatus?.status !== 'OK') return { skip: 'unavailable' };
  if (player.videoDetails?.videoId !== item.id) throw new Error('mismatch');
  const data = pageData(html);
  const current = data?.currentVideoEndpoint?.watchEndpoint?.videoId;
  if (current && current !== item.id) throw new Error('mismatch');
  const renderer = player.captions?.playerCaptionsTracklistRenderer;
  const panel = transcriptRequest(data);
  const input = { title: item.title, url: item.url, trackLabel: 'YouTube', languageCode: '', cues: [] };
  const context = pageContext(html);
  if (context?.client && panel) {
    let response;
    try {
      response = await youtubeData('get_panel', { context, ...panel }, signal, tabId);
    } catch (error) {
      if (signal.aborted || error.message !== 'networkError' || !defaultTrack(renderer)) throw error;
    }
    if (response) {
      const identities = findObjects(response.content, 'videoId');
      if (identities.some(id => id !== item.id)) throw new Error('mismatch');
      const cues = parseTranscriptPanelBody(response.content);
      if (cues.length && identities.length && !findObjects(response.content, 'continuationItemRenderer').length) {
        return { input: { ...input, cues } };
      }
    }
  }
  if (!renderer?.captionTracks?.length && !panel) return { skip: 'noCaptions' };
  const track = defaultTrack(renderer);
  if (!track) throw new Error('noBody');
  const body = await request(verifiedCaptionURL(track, item.id), signal);
  const cues = parseCaptionBody(body);
  if (!cues.length) throw new Error('noBody');
  return { input: { ...input, cues, languageCode: track.languageCode || '', trackLabel: textValue(track.name) } };
}
