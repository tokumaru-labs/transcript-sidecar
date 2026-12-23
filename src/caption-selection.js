// Caption language is independent of the Sidecar interface language.
function match(tracks, hint, exactOnly = false) {
  if (!hint) return -1;
  if (hint.vssId) {
    const exact = tracks.findIndex(t => t.vssId === hint.vssId);
    if (exact !== -1 || exactOnly) return exact;
  }
  const lang = String(hint.languageCode || '').toLowerCase();
  if (!lang) return -1;
  return tracks.findIndex(t => t.languageCode?.toLowerCase() === lang &&
    (!hint.kind || t.kind === hint.kind));
}

export function chooseCaption(tracks, manual, active, preferred) {
  const previous = match(tracks, manual, true);
  if (previous >= 0) return previous;
  if (active?.languageCode || active?.vssId) return match(tracks, active);
  const fallback = match(tracks, preferred);
  return fallback >= 0 ? fallback : tracks.length === 1 ? 0 : -1;
}
