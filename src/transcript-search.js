// Search a normalized copy. Boundaries map results back to the original cues;
// the text used for display, copy, and export is never modified.
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u;
const fold = value => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');

export function indexTranscript(cues) {
  const parts = [];
  const ends = [];
  let length = 0;
  let previous = '';
  for (const cue of cues) {
    const part = fold(cue.text);
    if (previous && part && !cjk.test(previous.slice(-1)) && !cjk.test(part[0])) {
      parts.push(' ');
      length++;
    }
    parts.push(part);
    length += part.length;
    ends.push(length);
    if (part) previous = part;
  }
  return { text: parts.join(''), ends };
}

export function matchTranscript(index, value) {
  const query = fold(value);
  if (!query) return null;
  const hits = new Set();
  let count = 0;
  let cue = 0;
  let from = 0;
  for (;;) {
    const at = index.text.indexOf(query, from);
    if (at < 0) break;
    while (index.ends[cue] <= at) cue++;
    from = at + query.length;
    hits.add(cue);
    while (index.ends[cue] < from) hits.add(++cue);
    count++;
  }
  return { hits, count };
}
